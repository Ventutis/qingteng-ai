import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

// Bundle the actual TypeScript module in memory; no extra test dependencies.
const bundled = await build({
  stdin: { contents: "export * from './src/data/storage'; export { analyzeMistakeAndGenerateReport } from './src/services/aiAnalyzer';", resolveDir: process.cwd() },
  bundle: true, write: false,
  platform: 'node', format: 'esm',
});
const { STORAGE_KEY, DEFAULT_SETTINGS, createWorkspace, parseWorkspace, loadWorkspace, saveWorkspace, analyzeMistakeAndGenerateReport } =
  await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`);

function mockStorage() {
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  return values;
}

test('fresh workspace has a distinct, non-deducting draft for each student', () => {
  mockStorage();
  const { data, error } = loadWorkspace();
  assert.equal(error, null);
  assert.equal(DEFAULT_SETTINGS.showLessonBalanceInReports, false);
  assert.equal(data.settings.showLessonBalanceInReports, false);
  const reports = Object.values(data.reportsByStudent).flat();
  assert.equal(new Set(reports.map((report) => report.id)).size, data.students.length);
  assert.ok(reports.every((report) => report.isDraft && report.lessonDeducted === 0));
  assert.equal(data.students.length, 1);
  assert.equal(data.students[0].isDemo, true);
  assert.match(reports[0].teacherComment, /实际课堂表现/);
});

test('reload restores students, edits, images, history selection, settings and theme', () => {
  mockStorage();
  const data = createWorkspace();
  const student = { ...data.students[0], id: 'added-student', name: '测试同学', remainingLessons: 18 };
  data.students.push(student);
  const report = {
    ...data.reportsByStudent['stu-1'][0],
    id: 'saved-report', studentId: student.id, isDraft: false,
    mistakeImage: 'data:image/png;base64,test', teacherComment: '修改后的点评',
    studentSnapshot: { ...student, remainingLessons: 17 },
    studioSnapshot: { studioName: '旧品牌', teacherName: '王老师', slogan: '旧标语', hideWatermark: true },
  };
  data.reportsByStudent[student.id] = [{ ...report, id: 'newer-report' }, report];
  data.selectedStudentId = student.id;
  data.selectedReportIds[student.id] = report.id;
  data.settings = { ...data.settings, studioName: '新品牌', apiKey: 'test-only-key', aiCreditsLeft: 7 };
  data.theme = 'navy';
  assert.equal(saveWorkspace(data), null);
  const reloaded = loadWorkspace();
  assert.equal(reloaded.error, null);
  assert.deepEqual(reloaded.data.students, data.students);
  assert.deepEqual(reloaded.data.reportsByStudent, data.reportsByStudent);
  assert.deepEqual(reloaded.data.settings, data.settings);
  assert.equal(reloaded.data.selectedReportIds[student.id], report.id);
  assert.equal(reloaded.data.selectedStudentId, student.id);
  assert.equal(reloaded.data.theme, 'navy');
  assert.equal(reloaded.data.reportsByStudent[student.id][1].studentSnapshot.remainingLessons, 17);
  assert.equal(reloaded.data.reportsByStudent[student.id][1].studioSnapshot.studioName, '旧品牌');
});

test('legacy v1 reports without voice notes or mastery load and behave as pending', () => {
  const values = mockStorage();
  const data = createWorkspace();
  for (const report of Object.values(data.reportsByStudent).flat()) {
    delete report.teacherVoiceNote;
    delete report.mastery_status;
    delete report.isDraft;
  }
  values.set(STORAGE_KEY, JSON.stringify(data));
  const restored = loadWorkspace();
  assert.equal(restored.error, null);
  assert.equal(restored.data.version, 1);
  assert.deepEqual(restored.data.reportsByStudent, data.reportsByStudent);
  for (const report of Object.values(restored.data.reportsByStudent).flat()) {
    assert.equal(report.mastery_status ?? 'pending', 'pending');
    assert.equal(report.teacherVoiceNote ?? '', '');
  }
});

test('voice notes and both mastery states round-trip without changing lesson balances or selections', () => {
  mockStorage();
  const data = createWorkspace();
  const report = data.reportsByStudent['stu-1'][0];
  report.isDraft = false;
  report.teacherVoiceNote = '今天主动检查出符号错误，还给同桌讲清思路。\n这点值得肯定！';
  data.selectedReportIds['stu-1'] = report.id;
  for (const status of ['mastered', 'pending']) {
    report.mastery_status = status;
    assert.equal(saveWorkspace(data), null);
    const restored = loadWorkspace();
    assert.equal(restored.error, null);
    assert.deepEqual(restored.data.reportsByStudent, data.reportsByStudent);
    assert.deepEqual(restored.data.students, data.students);
    assert.equal(restored.data.selectedReportIds['stu-1'], report.id);
  }
});

test('optional V2 fields reject malformed values while allowing empty voice notes', () => {
  for (const [field, values] of Object.entries({
    teacherVoiceNote: [null, 7, {}, []], mastery_status: [null, '', true, 'done', {}, []],
  })) {
    for (const value of values) {
      const data = createWorkspace();
      data.reportsByStudent['stu-1'][0][field] = value;
      assert.throws(() => parseWorkspace(JSON.stringify(data)), /Invalid feedback history/);
    }
  }
  const data = createWorkspace();
  data.reportsByStudent['stu-1'][0].teacherVoiceNote = '';
  assert.equal(parseWorkspace(JSON.stringify(data)).reportsByStudent['stu-1'][0].teacherVoiceNote, '');
});

test('local demo fuses real observations for preset and custom questions and preserves them in storage', async (t) => {
  mockStorage();
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return { ok: true, json: async () => ({ mode: 'demo' }) };
  });
  // Skip only the artificial demo latency.
  t.mock.method(globalThis, 'setTimeout', (callback) => { callback(); return 0; });
  const data = createWorkspace();
  const student = data.students[0];
  const initial = data.reportsByStudent[student.id][0];
  for (const mistakeText of [initial.originalQuestion, '自定义错题：二次函数区间最值漏算顶点，如何检查？']) {
    for (const teacherVoiceNote of [undefined, '   ', ' 今天主动检查出符号错误，还给同桌讲清思路！ ']) {
      const generated = await analyzeMistakeAndGenerateReport({ student, subject: student.subject,
        mistakeText, performance: initial.performance, deductLesson: 0, settings: data.settings, teacherVoiceNote });
      assert.equal(requests.at(-1).teacherVoiceNote, teacherVoiceNote);
      assert.equal(generated.teacherVoiceNote, teacherVoiceNote);
      assert.equal(generated.mastery_status ?? 'pending', 'pending');
      if (teacherVoiceNote?.trim()) {
        assert.ok(generated.teacherComment.startsWith(teacherVoiceNote.trim()));
        assert.match(generated.teacherComment, /同类练习/);
        assert.doesNotMatch(generated.teacherComment, /该生表现优秀|再接再厉|今天课堂状态很棒/);
      } else assert.ok(generated.teacherComment.trim());
      data.reportsByStudent[student.id] = [generated];
      assert.equal(saveWorkspace(data), null);
      const restored = loadWorkspace();
      assert.equal(restored.error, null);
      assert.equal(restored.data.reportsByStudent[student.id][0].teacherVoiceNote, teacherVoiceNote);
    }
  }
});

test('proxy and custom-key analysis preserve voice notes, with fusion instructions in the direct prompt', async (t) => {
  mockStorage();
  const data = createWorkspace();
  const student = data.students[0];
  const initial = data.reportsByStudent[student.id][0];
  const teacherVoiceNote = '今天主动用画图检查答案，特别细心。';
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, body: JSON.parse(options.body) });
    const result = { teacherComment: '今天主动画图检查答案，这份细心值得肯定。' };
    return { ok: true, json: async () => url === '/api/analyze'
      ? { mode: 'llm', result } : { choices: [{ message: { content: JSON.stringify(result) } }] } };
  });
  for (const apiKey of ['', 'test-only-key']) {
    const generated = await analyzeMistakeAndGenerateReport({ student, subject: student.subject,
      mistakeText: initial.originalQuestion, performance: initial.performance, deductLesson: 0,
      settings: { ...data.settings, apiKey }, teacherVoiceNote });
    assert.equal(generated.teacherVoiceNote, teacherVoiceNote);
    assert.match(generated.teacherComment, /画图检查答案/);
  }
  assert.equal(requests[0].body.teacherVoiceNote, teacherVoiceNote);
  const messages = requests[1].body.messages;
  assert.match(messages[0].content, /teacherComment 的核心骨架/);
  assert.match(messages[0].content, /严格禁止.*该生表现优秀、再接再厉/);
  assert.match(messages[0].content, /LaTeX/);
  assert.ok(messages[1].content[0].text.includes(teacherVoiceNote));
});

test('invalid selection IDs and empty history recover to usable selections', () => {
  const data = createWorkspace();
  data.selectedStudentId = 'missing';
  data.selectedReportIds['stu-1'] = 'missing-report';
  data.reportsByStudent['stu-1'] = [];
  const restored = parseWorkspace(JSON.stringify(data));
  assert.equal(restored.selectedStudentId, 'stu-1');
  assert.equal(restored.selectedReportIds['stu-1'], restored.reportsByStudent['stu-1'][0].id);
});

test('missing settings fields receive defaults without losing valid settings', () => {
  const data = createWorkspace();
  data.settings = { studioName: '保留品牌' };
  const restored = parseWorkspace(JSON.stringify(data));
  assert.equal(restored.settings.studioName, '保留品牌');
  assert.equal(restored.settings.aiCreditsLeft, 10);
  assert.equal(restored.settings.apiKey, '');
});

test('legacy v1 archives and malformed visibility settings safely default to hidden', () => {
  for (const value of [undefined, null, 'true', 'false', 0, 1, [], {}]) {
    const data = createWorkspace();
    data.settings.showLessonBalanceInReports = value;
    const restored = parseWorkspace(JSON.stringify(data));
    assert.equal(restored.version, 1);
    assert.equal(restored.settings.showLessonBalanceInReports, false);
    assert.deepEqual(restored.reportsByStudent, data.reportsByStudent);
  }
});

test('lesson balance visibility persists when enabled and when switched back off', () => {
  mockStorage();
  let data = createWorkspace();
  for (const enabled of [true, false]) {
    data.settings.showLessonBalanceInReports = enabled;
    assert.equal(saveWorkspace(data), null);
    const restored = loadWorkspace();
    assert.equal(restored.error, null);
    assert.equal(restored.data.settings.showLessonBalanceInReports, enabled);
    data = restored.data;
  }
});

test('corrupt JSON and unsupported versions never overwrite the stored archive on load', () => {
  for (const raw of ['{broken', JSON.stringify({ ...createWorkspace(), version: 99 })]) {
    const values = mockStorage();
    values.set(STORAGE_KEY, raw);
    const result = loadWorkspace();
    assert.ok(result.error);
    assert.ok(result.data.students.length);
    assert.equal(values.get(STORAGE_KEY), raw);
  }
});

test('invalid scores, arrays, student ownership and duplicate IDs are rejected', () => {
  const mutations = [
    (data) => { data.reportsByStudent['stu-1'][0].performance.focus = 6; },
    (data) => { data.reportsByStudent['stu-1'][0].knowledgeTags = null; },
    (data) => { data.reportsByStudent['stu-1'][0].studentId = 'stu-2'; },
    (data) => { data.students.push(data.students[0]); },
    (data) => { data.reportsByStudent['stu-1'].push(data.reportsByStudent['stu-1'][0]); },
    (data) => { data.students = []; },
  ];
  for (const mutate of mutations) {
    const data = createWorkspace();
    mutate(data);
    assert.throws(() => parseWorkspace(JSON.stringify(data)));
  }
});

test('quota failure keeps the previous complete snapshot and reports unsaved changes', () => {
  const values = mockStorage();
  const data = createWorkspace();
  assert.equal(saveWorkspace(data), null);
  const saved = values.get(STORAGE_KEY);
  globalThis.localStorage.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
  data.students[0].remainingLessons = 99;
  assert.match(saveWorkspace(data), /尚未保存/);
  assert.equal(values.get(STORAGE_KEY), saved);
});

test('unavailable browser storage returns a usable temporary workspace and visible error', () => {
  globalThis.localStorage = {
    getItem() { throw new DOMException('Blocked', 'SecurityError'); },
    setItem() { throw new DOMException('Blocked', 'SecurityError'); },
  };
  assert.ok(loadWorkspace().error);
  assert.ok(saveWorkspace(createWorkspace()));
});
