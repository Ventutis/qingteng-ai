import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import katex from 'katex';
const bundled = await build({ stdin: { contents: `
  export * from './src/data/classBatch';
  export * from './src/data/storage';
  export { ParentReportCard } from './src/components/ParentReportCard';
  export { MistakeWorksheet } from './src/components/MistakeWorksheet';
  export { createElement } from 'react';
  export { renderToStaticMarkup } from 'react-dom/server';
`, resolveDir: process.cwd() }, bundle: true, write: false, platform: 'node', format: 'cjs' });
const module = { exports: {} };
new Function('require', 'module', 'exports', bundled.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
const { createWorkspace, parseWorkspace, getClassGroups, getReportMistakes, filterLowLessonStudents,
  deductBatchLessons, createBatchSession, createMistake, createStudentOverride, publishClassBatch, UNASSIGNED_CLASS_ID,
  ParentReportCard, MistakeWorksheet, createElement, renderToStaticMarkup } = module.exports;

function fixture() {
  const data = createWorkspace(), original = data.students[0], initial = data.reportsByStudent[original.id][0];
  data.students = [original, { ...original, id: 'absent', name: '请假同学', remainingLessons: 5 }, { ...original, id: 'zero', name: '零课时同学', remainingLessons: 0 }];
  for (const student of data.students) {
    data.reportsByStudent[student.id] = [{ ...initial, id: `old-${student.id}`, studentId: student.id }];
    data.selectedReportIds[student.id] = `old-${student.id}`;
  }
  const group = { id: 'class-1', name: '初三数学班', grade: '初三', subject: '数学', teacherName: '陈老师', studentIds: data.students.map((student) => student.id) };
  data.classGroups = [group]; data.selectedClassId = group.id;
  const session = createBatchSession(group.id);
  const mistake = (id) => ({ ...createMistake(), id, originalQuestion: `${id} 原题 $x^2$`, errorCause: `${id} 错因`, knowledgeTags: [id],
    solutionSteps: [`${id} 解析第一步`, `${id} 解析第二步`], variants: [{ id: `${id}-v`, title: '巩固', content: `${id} 变式题干`, hint: `${id} 提示`, answer: `${id} 答案` }] });
  session.sharedMistakes = [mistake('shared-1'), mistake('shared-2'), mistake('shared-3')];
  session.studentOverrides[original.id] = { ...createStudentOverride(), teacherComment: '主动检查计算，今天很细心。', teacherVoiceNote: '观察事实', status: 'edited', personalExtraMistake: mistake('personal') };
  session.studentOverrides.absent = { ...createStudentOverride(), attended: false };
  data.batchSessionsByClass = { [group.id]: session };
  return { data, group, session, original };
}

test('legacy v1 archive migration preserves students and reports, exposing everyone under 未分班学生', () => {
  const data = createWorkspace(); delete data.classGroups;
  const restored = parseWorkspace(JSON.stringify(data));
  assert.equal(restored.version, 1);
  assert.deepEqual(restored.students, data.students);
  assert.deepEqual(restored.reportsByStudent, data.reportsByStudent);
  assert.deepEqual(restored.classGroups, []);
  const groups = getClassGroups(restored.students, restored.classGroups);
  assert.equal(groups[0].name, '未分班学生');
  assert.deepEqual(groups[0].studentIds, data.students.map((student) => student.id));
});

test('unassigned group includes only students outside saved groups and low lesson filter includes 0, 1 and 2 only', () => {
  const { data, group } = fixture();
  const students = [0, 1, 2, 3, 10].map((remainingLessons) => ({ ...data.students[0], id: String(remainingLessons), remainingLessons }));
  assert.deepEqual(filterLowLessonStudents(students).map((student) => student.remainingLessons), [0, 1, 2]);
  assert.deepEqual(getClassGroups(data.students, [{ ...group, studentIds: [data.students[0].id] }]).at(-1).studentIds, ['absent', 'zero']);
});

test('attendance deductions skip absent and zero-balance students, tolerate duplicates and never mutate', () => {
  const { data } = fixture();
  const before = structuredClone(data.students), id = data.students[0].id;
  const after = deductBatchLessons(data.students, [id, id, 'zero', 'missing']);
  assert.equal(after[0].remainingLessons, before[0].remainingLessons - 1);
  assert.equal(after[1].remainingLessons, 5);
  assert.equal(after[2].remainingLessons, 0);
  assert.deepEqual(data.students, before);
});

test('report helper returns nonempty multi-mistakes or synthesizes a lossless legacy item', () => {
  const { data, session } = fixture(), report = data.reportsByStudent[data.students[0].id][0];
  for (const mistakes of [undefined, []]) {
    const [item] = getReportMistakes({ ...report, mistakes });
    for (const key of ['originalQuestion', 'errorCause', 'knowledgeTags', 'solutionSteps', 'variants', 'mistakeImage']) assert.deepEqual(item[key], report[key]);
  }
  assert.equal(getReportMistakes({ ...report, mistakes: session.sharedMistakes }), session.sharedMistakes);
});

test('atomic publication synthesizes shared + personal reports, personalized comments and historical snapshots', () => {
  const { data, group, session, original } = fixture();
  const before = structuredClone(data);
  const result = publishClassBatch(data, group, session, true);
  const report = result.reportsByStudent[original.id][0];
  assert.equal(report.mistakes.length, 4);
  assert.equal(result.reportsByStudent.absent[0].mistakes.length, 3);
  assert.equal(report.originalQuestion, session.sharedMistakes[0].originalQuestion);
  assert.equal(report.teacherComment, session.studentOverrides[original.id].teacherComment);
  assert.equal(report.teacherVoiceNote, '观察事实');
  assert.equal(report.studioSnapshot.teacherName, '陈老师');
  assert.equal(report.lessonDeducted, 1);
  assert.equal(report.studentSnapshot.remainingLessons, original.remainingLessons - 1);
  assert.equal(result.reportsByStudent.absent[0].lessonDeducted, 0);
  assert.equal(result.reportsByStudent.zero[0].lessonDeducted, 0);
  assert.equal(result.reportsByStudent[original.id].length, 2);
  assert.deepEqual(data, before);
  report.mistakes[0].solutionSteps.push('独立修改');
  assert.equal(result.reportsByStudent.absent[0].mistakes[0].solutionSteps.length, 2);
  assert.equal(session.sharedMistakes[0].solutionSteps.length, 2);
});

test('repeated publication upserts the same reports without duplicate lesson charges; next session charges once', () => {
  const { data, group, session, original } = fixture();
  const first = publishClassBatch(data, group, session, true);
  const nextSession = { ...first.batchSessionsByClass[group.id], studentOverrides: { ...session.studentOverrides,
    [original.id]: { ...session.studentOverrides[original.id], teacherComment: '修改后的点评' } } };
  const second = publishClassBatch(first, group, nextSession, true);
  assert.deepEqual(second.students, first.students);
  assert.equal(second.reportsByStudent[original.id].length, 2);
  assert.equal(second.reportsByStudent[original.id][0].id, first.reportsByStudent[original.id][0].id);
  assert.equal(second.reportsByStudent[original.id][0].teacherComment, '修改后的点评');
  const fresh = { ...createBatchSession(group.id), sharedMistakes: session.sharedMistakes };
  assert.equal(publishClassBatch(second, group, fresh, true).students[0].remainingLessons, 0);
});

test('demo publication remains draft and never charges; blank manual diagnoses are rejected atomically', () => {
  const { data, group, session } = fixture();
  const demo = publishClassBatch(data, group, { ...session, generationMode: 'demo' }, true);
  assert.deepEqual(demo.students, data.students);
  assert.ok(Object.values(demo.reportsByStudent).every((reports) => reports[0].isDraft && reports[0].lessonDeducted === 0));
  assert.throws(() => publishClassBatch(data, group, createBatchSession(group.id), true), /题干/);
  assert.throws(() => publishClassBatch(data, group, { ...session, sharedMistakes: [] }, true));
  assert.throws(() => publishClassBatch(data, group, { ...session, sharedMistakes: [...session.sharedMistakes, createMistake()] }, true));
});

test('batch archive survives v1 round-trip with selections, attendance, multi-mistakes and charge guards', () => {
  const { data, group, session } = fixture();
  const saved = publishClassBatch(data, group, session, true);
  assert.deepEqual(parseWorkspace(JSON.stringify(saved)), saved);
});

test('image-only shared and personal mistakes publish and round-trip in the unchanged v1 archive', () => {
  for (const originalQuestion of ['', '   ']) {
    const { data, group, session, original } = fixture();
    const mistakeImage = 'data:image/png;base64,fixture';
    session.sharedMistakes = session.sharedMistakes.map((item) => ({ ...item, originalQuestion, mistakeImage }));
    Object.assign(session.studentOverrides[original.id].personalExtraMistake, { originalQuestion, mistakeImage });
    const before = structuredClone(data);
    const saved = publishClassBatch(data, group, session, true);
    for (const student of data.students) {
      const report = saved.reportsByStudent[student.id][0];
      assert.equal(report.originalQuestion, originalQuestion);
      assert.equal(report.mistakeImage, mistakeImage);
      for (const item of report.mistakes) {
        assert.equal(item.originalQuestion, originalQuestion);
        assert.equal(item.mistakeImage, mistakeImage);
        assert.ok(item.solutionSteps.length);
      }
    }
    assert.equal(saved.version, 1);
    assert.deepEqual(parseWorkspace(JSON.stringify(saved)), saved);
    assert.deepEqual(data, before);
  }
});

test('image-only publication still requires a question source, error cause and solution steps', () => {
  for (const patch of [{ mistakeImage: undefined }, { errorCause: ' ' }, { solutionSteps: ['', ' '] }]) {
    const { data, group, session } = fixture();
    Object.assign(session.sharedMistakes[0], { originalQuestion: '', mistakeImage: 'data:image/png;base64,fixture' }, patch);
    const before = structuredClone(data);
    assert.throws(() => publishClassBatch(data, group, session, true), /请完成每道错题/);
    assert.deepEqual(data, before);
  }
});

test('malformed optional class, session and mistake data is rejected without silently dropping archives', () => {
  const mutations = [
    (data) => { data.classGroups = {}; },
    (data) => { data.classGroups[0].studentIds.push('unknown'); },
    (data) => { data.classGroups.push(data.classGroups[0]); },
    (data) => { data.classGroups[0].subject = 'invalid'; },
    (data) => { data.selectedClassId = 'unknown'; },
    (data) => { data.batchSessionsByClass['class-1'].sharedMistakes = []; },
    (data) => { data.batchSessionsByClass['class-1'].date = '2026-02-31'; },
    (data) => { data.batchSessionsByClass['class-1'].studentOverrides.absent.performance.focus = 6; },
    (data) => { data.batchSessionsByClass['class-1'].studentOverrides.absent.status = 'done'; },
    (data) => { data.batchSessionsByClass['class-1'].studentOverrides.absent.personalExtraMistake = { id: 'invalid' }; },
    (data) => { data.reportsByStudent[data.students[0].id][0].mistakes = [null]; },
    (data) => { data.reportsByStudent[data.students[0].id][0].classId = 123; },
  ];
  for (const mutate of mutations) { const { data } = fixture(); mutate(data); assert.throws(() => parseWorkspace(JSON.stringify(data))); }
});

test('unassigned batch sessions also round-trip without requiring a fabricated class', () => {
  const { data, session } = fixture(); data.classGroups = []; data.selectedClassId = UNASSIGNED_CLASS_ID;
  data.batchSessionsByClass = { [UNASSIGNED_CLASS_ID]: { ...session, classId: UNASSIGNED_CLASS_ID } };
  assert.equal(parseWorkspace(JSON.stringify(data)).batchSessionsByClass[UNASSIGNED_CLASS_ID].sharedMistakes.length, 3);
});

test('all themes render compact multi-question cards with teacher comment first, KaTeX and only explicit colors', () => {
  const { data, group, session, original } = fixture();
  const saved = publishClassBatch(data, group, session, false), report = saved.reportsByStudent[original.id][0];
  for (const theme of ['emerald', 'navy', 'amber']) {
    const html = renderToStaticMarkup(createElement(ParentReportCard, { student: original, report, settings: data.settings, theme, className: group.name }));
    assert.ok(html.indexOf('老师专属点评') < html.indexOf('错题 1'));
    assert.match(html, /完整分步解析与同类变式巩固题已排版至配套 A4 错题打印单/);
    assert.match(html, /katex/);
    for (const id of ['shared-1', 'shared-2', 'shared-3', 'personal']) { assert.ok(html.includes(`${id} 错因`)); assert.ok(!html.includes(`${id} 解析第一步`)); }
    assert.doesNotMatch(html, /oklch|color-mix|var\(/);
  }
});

test('A4 includes every shared and personal question, full steps, all variants and answer spaces', () => {
  const { data, group, session, original } = fixture();
  const saved = publishClassBatch(data, group, session, false), report = saved.reportsByStudent[original.id][0];
  const html = renderToStaticMarkup(createElement(MistakeWorksheet, { student: original, report, settings: data.settings, className: group.name }));
  assert.match(html, /初三数学班/); assert.match(html, new RegExp(original.name));
  for (const id of ['shared-1', 'shared-2', 'shared-3', 'personal']) {
    for (const suffix of ['解析第一步', '解析第二步', '变式题干', '答案']) assert.ok(html.includes(`${id} ${suffix}`));
  }
  assert.equal((html.match(/【原题重做区】/g) ?? []).length, 4);
  assert.equal((html.match(/【变式作答区】/g) ?? []).length, 4);
});

test('one to three image-only mistakes render with no empty original row and consistent cut lines', () => {
  const { data, session, original } = fixture();
  for (const count of [1, 2, 3]) {
    for (const originalQuestion of ['', '  ']) {
      const mistakes = session.sharedMistakes.slice(0, count).map((item, i) => ({ ...item, originalQuestion,
        mistakeImage: `data:image/png;base64,fixture${i}` }));
      const report = { ...data.reportsByStudent[original.id][0], mistakes };
      for (const theme of ['emerald', 'navy', 'amber']) {
        const html = renderToStaticMarkup(createElement(ParentReportCard, { student: original, report, settings: data.settings, theme }));
        assert.equal((html.match(/<img /g) ?? []).length, count);
        assert.doesNotMatch(html, /原题摘要：|暂未录入原题|oklch|color-mix/);
        for (const img of html.match(/<img [^>]+>/g)) {
          assert.match(img, /src="data:image\/png;base64,fixture\d"/);
          assert.match(img, new RegExp(`max-height:${count >= 2 ? 160 : 220}px`));
          for (const style of ['display:block', 'max-width:100%', 'object-fit:contain', 'border-radius:8px',
            'border:1px solid #', 'background-color:#FFFFFF', 'padding:4px', 'margin-bottom:8px']) assert.ok(img.includes(style), style);
        }
      }
      const worksheet = renderToStaticMarkup(createElement(MistakeWorksheet, { student: original, report, settings: data.settings }));
      assert.equal((worksheet.match(/<img /g) ?? []).length, count);
      assert.doesNotMatch(worksheet, /<strong>原题：|暂未录入原题/);
      for (let i = 1; i <= count; i++) assert.ok(worksheet.includes(`✂ 剪裁线 · 错题 ${i} 参考解析与答案（老师 / 家长留存）`));
    }
  }
});

test('two and three compact mistakes preserve long question text and complete formulas with their images', () => {
  const { data, session, original } = fixture();
  // The formula crosses the old 160-character cutoff; the tail also exceeds 180 characters.
  const prefix = '题干条件'.repeat(38);
  const question = `${prefix}$\\frac{x+123}{y+456}$。${'补充条件'.repeat(30)}完整题干结尾`;
  const formula = katex.renderToString('\\frac{x+123}{y+456}', { output: 'html' });
  for (const count of [2, 3]) {
    const mistakes = session.sharedMistakes.slice(0, count).map((item) => ({ ...item,
      originalQuestion: question, mistakeImage: 'data:image/png;base64,fixture' }));
    const report = { ...data.reportsByStudent[original.id][0], mistakes };
    for (const Component of [ParentReportCard, MistakeWorksheet]) {
      const html = renderToStaticMarkup(createElement(Component, { student: original, report, settings: data.settings, theme: 'emerald' }));
      assert.equal(html.split(prefix).length - 1, count);
      assert.equal((html.match(/完整题干结尾/g) ?? []).length, count);
      assert.equal((html.match(/<img /g) ?? []).length, count);
      assert.equal(html.split(formula).length - 1, count);
      assert.doesNotMatch(html, /katex-error|…/);
    }
  }
});

test('missing both image and text shows an explicit original-question fallback', () => {
  const { data, session, original } = fixture();
  const report = { ...data.reportsByStudent[original.id][0], mistakes: [{ ...session.sharedMistakes[0], originalQuestion: '' }] };
  for (const Component of [ParentReportCard, MistakeWorksheet]) {
    const html = renderToStaticMarkup(createElement(Component, { student: original, report, settings: data.settings, theme: 'emerald' }));
    assert.match(html, /暂未录入原题/);
  }
});
