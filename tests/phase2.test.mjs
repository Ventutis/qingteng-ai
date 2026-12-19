import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../server/index.mjs';
import { createCodeStore } from '../server/codeStore.mjs';
import { createConfigStore } from '../server/configStore.mjs';

const bundle = await build({ stdin: { contents: `
  export * from './src/data/storage';
  export * from './src/data/classBatch';
  export * from './src/data/commentStyles';
  export * from './src/data/mistakeBank';
  export * from './src/data/studyRoom';
  export * from './src/data/englishStudio';
  export * from './src/data/monthlySummary';
  export * from './src/services/aiAnalyzer';
  export { MonthlyProgressReport, formatMonthlyWechatText } from './src/components/MonthlyProgressReport';
  export { StudyRoomPanel } from './src/components/StudyRoomPanel';
  export { PreExamPaper } from './src/components/MistakeBankModal';
  export { LessonBalanceToggle } from './src/components/LessonBalanceToggle';
  export { createElement } from 'react';
  export { renderToStaticMarkup } from 'react-dom/server';
`, resolveDir: process.cwd() }, bundle: true, write: false, platform: 'node', format: 'cjs' });
const mod = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);
const { createWorkspace, parseWorkspace, DEFAULT_SETTINGS, createBatchSession, createStudentOverride, getReportMistakes,
  publishClassBatch, updateStudentOverride, COMMENT_STYLES, getBatchCommentStyle, synthesizeBatchComment, commentStylePrompt,
  buildMistakeBank, filterMistakeBank, normalizeQuestion, createDefaultStudyLog, formatWechatSummary,
  VOCABULARY_PACKS, getStudyMistakeOptions, buildMonthlySummary, analyzeMistakeAndGenerateReport,
  MonthlyProgressReport, formatMonthlyWechatText, StudyRoomPanel, PreExamPaper, LessonBalanceToggle,
  createElement, renderToStaticMarkup } = mod.exports;
const noop = () => {};
const render = (component, props) => renderToStaticMarkup(createElement(component, props));
function fixture() {
  const data = createWorkspace();
  const original = data.students[0], initial = data.reportsByStudent[original.id][0];
  data.students = [0, 1, 2].map((i) => ({ ...original, id: `s${i}`, name: `学生${i}`, grade: i === 2 ? '高一' : '初三', remainingLessons: i }));
  data.reportsByStudent = Object.fromEntries(data.students.map((student, i) => [student.id, [{ ...initial,
    studentId: student.id, id: `r${i}`, isDraft: false, date: `2026-12-0${i + 1}`,
    originalQuestion: i === 1 ? '  求  x = 2  时的值 ' : '求 x=2 时的值',
    knowledgeTags: [`标签${i}`], classId: i === 2 ? 'b' : 'a' }]]));
  data.selectedStudentId = 's0'; data.selectedReportIds = { s0: 'r0', s1: 'r1', s2: 'r2' };
  data.classGroups = [{ id: 'a', name: '甲班', grade: '初三', subject: '数学', teacherName: '林老师', studentIds: ['s0', 's1'] },
    { id: 'b', name: '乙班', grade: '高一', subject: '数学', teacherName: '林老师', studentIds: ['s2'] }];
  return data;
}

test('phase2: rotating batch styles produce different structures anchored to each personal note and rating', () => {
  const data = fixture(), group = { ...data.classGroups[0], studentIds: data.students.map((s) => s.id) };
  const session = createBatchSession(group.id);
  session.sharedMistakes = getReportMistakes(data.reportsByStudent.s0[0]);
  for (const [i, student] of data.students.entries()) session.studentOverrides[student.id] = {
    ...createStudentOverride(), teacherVoiceNote: `观察${i}：主动检查第${i + 1}步`, performance: { focus: i + 1, standard: 4, interaction: 4, homework: 4 } };
  const saved = publishClassBatch(data, group, session, false);
  const comments = data.students.map((s, i) => {
    const comment = saved.reportsByStudent[s.id][0].teacherComment;
    assert.ok(comment.includes(`观察${i}`)); assert.ok(comment.includes(`${i + 1}/5`));
    return comment.replace(s.name, '同学');
  });
  assert.equal(new Set(comments).size, 3);
  assert.match(comments[0], /小目标/); assert.match(comments[1], /诊断重点/); assert.match(comments[2], /行动分两步/);
  assert.deepEqual([0, 1, 2, 3].map(getBatchCommentStyle), ['encourage', 'rigorous', 'pragmatic', 'encourage']);
  session.studentOverrides.s0.teacherComment = '老师手写点评';
  assert.equal(publishClassBatch(data, group, session, false).reportsByStudent.s0[0].teacherComment, '老师手写点评');
});

test('phase2: proxy, direct-key and local demo receive all three persona styles without changing legacy behavior', async (t) => {
  const data = fixture(), student = data.students[0], report = data.reportsByStudent.s0[0];
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push(JSON.parse(options.body));
    return { ok: true, json: async () => url === '/api/analyze' ? { mode: 'demo' }
      : { choices: [{ message: { content: JSON.stringify({ teacherComment: '检查第二步。' }) } }] } };
  });
  for (const style of COMMENT_STYLES) {
    const input = { student, subject: '数学', mistakeText: report.originalQuestion, teacherVoiceNote: '检查第二步',
      performance: report.performance, deductLesson: 0, settings: data.settings, commentStyle: style };
    const demo = await analyzeMistakeAndGenerateReport(input);
    assert.equal(requests.at(-1).commentStyle, style);
    assert.equal(demo.teacherComment, synthesizeBatchComment(student, report.performance, input.teacherVoiceNote, style, 1));
    assert.equal(demo.isDraft, true); assert.equal(demo.lessonDeducted, 0);
    await analyzeMistakeAndGenerateReport({ ...input, settings: { ...data.settings, apiKey: 'test-key' } });
    assert.ok(requests.at(-1).messages[0].content.includes(commentStylePrompt(style)));
    assert.match(requests.at(-1).messages[0].content, /LaTeX/);
  }
});

test('phase2: actual server forwards valid persona instructions and safely ignores invalid style values', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qingteng-phase2-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const requests = [];
  const listen = async (server) => {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
    return `http://127.0.0.1:${server.address().port}`;
  };
  const upstreamUrl = await listen(http.createServer(async (req, res) => {
    let raw = ''; for await (const chunk of req) raw += chunk;
    requests.push(JSON.parse(raw)); res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { content: '{"teacherComment":"测试点评"}' } }] }));
  }));
  const configStore = createConfigStore(path.join(dir, 'config.json'));
  configStore.updateConfig({ openaiApiKey: 'test-only', openaiBaseUrl: upstreamUrl, freeTrialLimit: 10 });
  const url = await listen(createServer({ codeStore: createCodeStore(path.join(dir, 'codes.json')), configStore }));
  for (const commentStyle of [...COMMENT_STYLES, '__proto__']) {
    const response = await fetch(`${url}/api/analyze`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Id': 'phase2' },
      body: JSON.stringify({ student: { name: '测试学生' }, subject: '数学', mistakeText: '$x=2$', teacherVoiceNote: '核对符号', performance: { focus: 2 }, commentStyle }) });
    assert.equal(response.status, 200);
    const prompt = requests.at(-1).messages[0].content;
    if (COMMENT_STYLES.includes(commentStyle)) { assert.ok(prompt.includes(`commentStyle=${commentStyle}`)); assert.match(prompt, /四项评分差异/); }
    else assert.doesNotMatch(prompt, /commentStyle=/);
    assert.match(requests.at(-1).messages[1].content[0].text, /核对符号/);
  }
});

test('phase2: asset bank deduplicates across v1 and multi-mistake reports, counts unique students and excludes drafts', () => {
  const data = fixture();
  const first = data.reportsByStudent.s0[0];
  data.reportsByStudent.s0.push({ ...first, id: 'repeat', date: '2026-12-10', mistakes: getReportMistakes(first) });
  data.reportsByStudent.s1.push({ ...first, id: 'draft', studentId: 's1', isDraft: true, originalQuestion: '不入库' });
  const before = JSON.stringify(data);
  const assets = buildMistakeBank(data.reportsByStudent, data.students, data.classGroups);
  assert.equal(assets.length, 1); assert.equal(assets[0].errorStudentCount, 3);
  assert.deepEqual(assets[0].classIds, ['a', 'b']); assert.deepEqual(assets[0].grades, ['初三', '高一']);
  assert.deepEqual(assets[0].knowledgeTags, ['标签0', '标签1', '标签2']);
  assert.equal(assets[0].latestDate, '2026-12-10'); assert.equal(JSON.stringify(data), before);
  assert.notEqual(normalizeQuestion('AB=2'), normalizeQuestion('A B=2'));
  assert.notEqual(normalizeQuestion('x=2'), normalizeQuestion('X=2'));
  assert.notEqual(normalizeQuestion('x²=4'), normalizeQuestion('x2=4'));
  assert.equal(normalizeQuestion('ｘ＝２'), normalizeQuestion('x=2'));
});

test('phase2: asset bank isolates subjects/images and filters by class, student, grade, tags and search', () => {
  const data = fixture(), first = data.reportsByStudent.s0[0];
  data.reportsByStudent.s0.push({ ...first, id: 'english', subject: '英语' },
    { ...first, id: 'img1', originalQuestion: '', mistakeImage: 'data:image/png;base64,A' },
    { ...first, id: 'img2', originalQuestion: '', mistakeImage: 'data:image/png;base64,B' },
    { ...first, id: 'empty', originalQuestion: '', mistakeImage: undefined });
  const assets = buildMistakeBank(data.reportsByStudent, data.students, data.classGroups);
  assert.equal(assets.length, 4); assert.equal(assets[0].errorStudentCount, 3);
  assert.equal(filterMistakeBank(assets, { classId: 'b' }).length, 1);
  assert.equal(filterMistakeBank(assets, { studentId: 's2' }).length, 1);
  assert.equal(filterMistakeBank(assets, { subject: '英语', studentId: 's2' }).length, 0);
  assert.equal(filterMistakeBank(assets, { grade: '高一', knowledgeTag: '标签2', search: 'x = 2' }).length, 1);
  assert.equal(filterMistakeBank(assets, { classId: 'missing' }).length, 0);
});

test('phase2: pre-exam paper renders KaTeX, numbered originals and one variant each with an answer section', () => {
  const data = fixture(), asset = buildMistakeBank(data.reportsByStudent, data.students, data.classGroups)[0];
  asset.originalQuestion = '求 $x^2=4$ 的解';
  asset.variants = [{ id: 'a', content: '$x^2=9$', answer: '$x=\\pm3$', hint: '开方', title: '变式' }, { id: 'b', content: '第二变式不应出现', answer: '', hint: '', title: '' }];
  const html = render(PreExamPaper, { assets: [asset], title: '<script>标题</script>', header: '初三甲班', includeVariants: true });
  assert.match(html, /katex/); assert.match(html, /参考答案与解析/); assert.match(html, /初三甲班/);
  assert.doesNotMatch(html, /第二变式不应出现|<script>/);
  assert.equal((html.match(/class="pre-exam-writing"/g) ?? []).length, 2);
  assert.equal((render(PreExamPaper, { assets: [asset], title: '', header: '', includeVariants: false }).match(/class="pre-exam-writing"/g) ?? []).length, 1);
});

test('phase2: legacy logs and valid mistake/vocabulary attachments round-trip under v1', () => {
  const data = fixture(), student = data.students[0];
  const items = [undefined, { kind: 'mistake', subject: '数学', question: '$x^2=4$', errorCause: '漏负根', knowledgeTags: ['方程'] },
    { kind: 'vocab', title: '核心词', words: VOCABULARY_PACKS[0].words.slice(0, 6) }];
  for (const linkedStudyItem of items) {
    const log = { ...createDefaultStudyLog(student, '2026-12-11'), ...(linkedStudyItem ? { linkedStudyItem } : {}) };
    data.studyLogsByStudent = { [student.id]: [log] };
    const restored = parseWorkspace(JSON.stringify(data));
    assert.equal(restored.version, 1); assert.deepEqual(restored.studyLogsByStudent, data.studyLogsByStudent);
  }
});

test('phase2: malformed optional attachments reject instead of corrupting saved logs', () => {
  const data = fixture(), student = data.students[0];
  for (const linkedStudyItem of [null, [], 'bad', { kind: 'other' }, { kind: 'mistake', subject: '历史', question: '题', errorCause: '', knowledgeTags: [] },
    { kind: 'mistake', subject: '数学', question: '题', errorCause: '', knowledgeTags: [7] },
    { kind: 'vocab', title: '词单', words: [{ word: 'one', meaning: '一' }] },
    { kind: 'vocab', title: '词单', words: Array(6).fill({ word: 'same', meaning: '重复' }) },
    { kind: 'vocab', title: '词单', words: VOCABULARY_PACKS[0].words.slice(0, 9) }]) {
    data.studyLogsByStudent = { [student.id]: [{ ...createDefaultStudyLog(student, '2026-12-11'), linkedStudyItem }] };
    assert.throws(() => parseWorkspace(JSON.stringify(data)), /study/i);
  }
});

test('phase2: study options restrict ownership/date/drafts while allowing the current editable mistake', () => {
  const data = fixture(), report = data.reportsByStudent.s0[0];
  const draft = { ...report, id: 'draft', isDraft: true, originalQuestion: '当前题' };
  const options = getStudyMistakeOptions('s0', '2026-12-11', [report, draft, ...data.reportsByStudent.s1,
    { ...report, id: 'future', date: '2027-01-01', originalQuestion: '未来题' }], draft);
  assert.equal(options.length, 2); assert.ok(options.some((o) => o.item.question === '当前题'));
  assert.equal(getStudyMistakeOptions('s0', '2026-12-11', [draft]).length, 0);
});

test('phase2: linked summaries and all three themed PNG subtrees show math/vocab without enabling daily renewal', () => {
  const data = fixture(), student = data.students[0];
  for (const linkedStudyItem of [{ kind: 'mistake', subject: '数学', question: '$x^2=4$', errorCause: '漏负根', knowledgeTags: ['方程'] },
    { kind: 'vocab', title: '核心词', words: VOCABULARY_PACKS[0].words.slice(0, 6) }]) {
    const log = { ...createDefaultStudyLog(student, '2026-12-11'), linkedStudyItem };
    const text = formatWechatSummary(student, log, data.settings);
    assert.match(text, /今日重点学情巩固/); assert.doesNotMatch(text, /剩余|续课|续费|\$/);
    for (const theme of ['emerald', 'navy', 'amber']) {
      const html = render(StudyRoomPanel, { student, settings: data.settings, logs: [log], date: log.date, theme,
        onDateChange: noop, onThemeChange: noop, onUpdateLog: noop, onUpdateSettings: noop });
      const card = html.slice(html.indexOf('data-study-report'), html.indexOf('study-export-actions'));
      assert.match(card, /今日重点学情巩固/); assert.doesNotMatch(card, /oklch|color-mix|var\(|剩余|续课/);
      if (linkedStudyItem.kind === 'mistake') assert.match(card, /katex/); else assert.match(card, /environment/);
    }
  }
});

test('phase2: daily defaults hidden, monthly defaults visible, malformed optional values migrate safely', () => {
  assert.equal(DEFAULT_SETTINGS.showLessonBalanceInReports, false);
  assert.equal(DEFAULT_SETTINGS.showLessonBalanceInMonthly, true);
  for (const value of [undefined, null, 1, 'false', [], {}]) {
    const data = fixture(); data.settings.showLessonBalanceInMonthly = value;
    const settings = parseWorkspace(JSON.stringify(data)).settings;
    assert.equal(settings.showLessonBalanceInMonthly, true); assert.equal(settings.showLessonBalanceInReports, false);
  }
  for (const value of [false, true]) {
    const data = fixture(); data.settings.showLessonBalanceInMonthly = value;
    assert.equal(parseWorkspace(JSON.stringify(data)).settings.showLessonBalanceInMonthly, value);
  }
});

test('phase2: monthly toolbar, card and clipboard use independent visibility while legacy component calls still work', () => {
  const data = fixture(), student = data.students[0], summary = buildMonthlySummary(data.reportsByStudent.s0);
  for (const monthly of [false, true]) for (const daily of [false, true]) {
    const settings = { ...data.settings, showLessonBalanceInReports: daily, showLessonBalanceInMonthly: monthly };
    const patches = [];
    LessonBalanceToggle({ settings, monthly: true, onUpdateSettings: (patch) => patches.push(patch) }).props.onClick();
    assert.deepEqual(patches, [{ showLessonBalanceInMonthly: !monthly }]);
    const html = render(MonthlyProgressReport, { student, settings, summary, summaryText: '', palette: {}, showLessonBalance: monthly });
    assert.equal(html.includes('当前课时进度'), monthly);
    assert.equal(formatMonthlyWechatText(student, settings, summary, '', monthly).includes('当前剩余'), monthly);
    assert.equal(render(MonthlyProgressReport, { student, settings, summary, summaryText: '', palette: {} }).includes('当前课时进度'), daily);
  }
});


test('phase2: edits to evidence invalidate AI comments while preserving manually authored feedback', () => {
  const generated = { ...createStudentOverride(), teacherComment: '旧观察生成的点评', commentGenerated: true };
  assert.equal(updateStudentOverride(generated, { teacherVoiceNote: '今天改用新方法' }).teacherComment, '');
  assert.equal(updateStudentOverride(generated, { performance: { ...generated.performance, focus: 2 } }).teacherComment, '');
  const manual = updateStudentOverride(generated, { teacherComment: '老师手写补充' });
  assert.equal(manual.commentGenerated, false);
  assert.equal(updateStudentOverride(manual, { teacherVoiceNote: '新观察' }).teacherComment, '老师手写补充');
  assert.equal(updateStudentOverride(generated, { attended: false }).teacherComment, generated.teacherComment);
  const data = fixture(), group = data.classGroups[0], session = createBatchSession(group.id);
  session.studentOverrides.s0 = generated; data.batchSessionsByClass = { [group.id]: session };
  assert.equal(parseWorkspace(JSON.stringify(data)).batchSessionsByClass[group.id].studentOverrides.s0.commentGenerated, true);
  session.studentOverrides.s0.commentGenerated = 'bad';
  assert.throws(() => parseWorkspace(JSON.stringify(data)));
});
