import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

const bundled = await build({
  stdin: { contents: "export * from './src/data/studyRoom'; export * from './src/data/storage'; export * from './src/services/workspaceSync';", resolveDir: process.cwd() },
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const { createDefaultStudyLog, computeCompletionStats, formatWechatSummary, createWorkspace,
  parseWorkspace, saveWorkspace, loadWorkspace, createWorkspaceSync } = await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
);
const date = '2026-12-10';
const task = (id, status = 'todo', checkedByTeacher = false) => ({ id, subject: '数学', title: `练习 ${id}`, status, checkedByTeacher });
function fixture() {
  const data = parseWorkspace(JSON.stringify(createWorkspace()));
  const student = data.students[0];
  const secondStudent = { ...student, id: 'real-student', name: '测试学生', isDemo: false };
  data.students.push(secondStudent);
  data.reportsByStudent[secondStudent.id] = [];
  const normalized = parseWorkspace(JSON.stringify(data));
  data.reportsByStudent = normalized.reportsByStudent;
  data.selectedReportIds = normalized.selectedReportIds;
  const log = { ...createDefaultStudyLog(student, date), checkInTime: '16:05', checkOutTime: '20:30',
    tasks: [task('one', 'done', true), task('two', 'revising'), { ...task('three'), subject: '综合' }],
    focusTags: ['独立高效', '主动提问'], note: '今天主动检查了计算过程。\n请带好明天的练习册。' };
  data.studyLogsByStudent = { [student.id]: [log], [data.students[1].id]: [] };
  return { data, student, log };
}

test('default log is deterministic, empty, student/date specific and does not mutate inputs', () => {
  const student = Object.freeze(createWorkspace().students[0]);
  const log = createDefaultStudyLog(student, date);
  assert.deepEqual(log, { id: `study-${student.id}-${date}`, studentId: student.id, date,
    checkInTime: '', checkOutTime: '', tasks: [], focusTags: [], note: '' });
  assert.deepEqual(createDefaultStudyLog(student, date), log);
  assert.notEqual(createDefaultStudyLog(student, '2026-12-11').id, log.id);
  assert.notEqual(createDefaultStudyLog({ ...student, id: 'other' }, date).id, log.id);
  log.tasks.push(task('one'));
  log.focusTags.push('独立高效');
  const fresh = createDefaultStudyLog(student, date);
  assert.deepEqual(fresh.tasks, []);
  assert.deepEqual(fresh.focusTags, []);
});

test('completion counts only done tasks, independently of verification, with rounded percentages', () => {
  const tasks = Object.freeze([Object.freeze(task('a', 'done')), Object.freeze(task('b', 'revising', true)), Object.freeze(task('c', 'todo', true))]);
  assert.deepEqual(computeCompletionStats(tasks), { done: 1, total: 3, percent: 33 });
  assert.deepEqual(computeCompletionStats([task('a', 'done'), task('b', 'done'), task('c')]), { done: 2, total: 3, percent: 67 });
  assert.deepEqual(computeCompletionStats([task('a', 'done')]), { done: 1, total: 1, percent: 100 });
  assert.deepEqual(computeCompletionStats([task('a', 'revising')]), { done: 0, total: 1, percent: 0 });
  assert.deepEqual(computeCompletionStats([]), { done: 0, total: 0, percent: 0 });
});

test('WeChat summary includes branding, attendance, all task statuses, verification, tags and teacher note', () => {
  const { student, log, data } = fixture();
  const before = structuredClone(log);
  const text = formatWechatSummary({ ...student, remainingLessons: 4 }, log, data.settings);
  for (const part of [data.settings.studioName, student.name, student.grade, date, '16:05', '20:30', '1/3 项（33%）',
    '[数学] 练习 one · 已完成 · 老师已核验', '订正中 · 待老师核验', '[综合] 练习 three · 待完成',
    '独立高效、主动提问', log.note, data.settings.teacherName, data.settings.slogan, '青藤学情 AI']) assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /续课温馨提醒|undefined|NaN/);
  assert.deepEqual(log, before);
});

test('WeChat empty state makes no attendance, homework or performance claims', () => {
  const data = createWorkspace();
  const student = { ...data.students[0], remainingLessons: 4 };
  const text = formatWechatSummary(student, createDefaultStudyLog(student, date), { ...data.settings, hideWatermark: true, slogan: '' });
  assert.match(text, /到校：未打卡 ｜ 离校：未打卡/);
  assert.match(text, /0\/0 项（0%）/);
  assert.match(text, /暂未添加作业/);
  assert.match(text, /专注表现：待老师记录/);
  assert.match(text, /老师寄语：待老师补充/);
  assert.doesNotMatch(text, /青藤学情 AI|续课温馨提醒|undefined|NaN/);
});

test('WeChat balances and renewal notices are hidden by default or explicitly off', () => {
  const { data, student, log } = fixture();
  for (const showLessonBalanceInReports of [undefined, false]) {
    for (const remainingLessons of [0, 1, 2, 3, 4]) {
      const text = formatWechatSummary({ ...student, remainingLessons }, log, { ...data.settings, showLessonBalanceInReports });
      assert.doesNotMatch(text, /剩余|续课|续费/);
      assert.ok(text.includes(log.note));
    }
  }
});

test('opted-in WeChat summary shows balances and polite renewal notice only at three lessons or below', () => {
  const { data, student, log } = fixture();
  data.settings.showLessonBalanceInReports = true;
  for (const remainingLessons of [0, 1, 2, 3]) {
    const text = formatWechatSummary({ ...student, remainingLessons }, log, data.settings);
    assert.ok(text.includes(`剩余课时：${remainingLessons} 节`));
    assert.ok(text.includes(`当前剩余 ${remainingLessons} 节课`));
    assert.match(text, /如需继续伴学，欢迎提前与老师沟通/);
  }
  const text = formatWechatSummary({ ...student, remainingLessons: 4 }, log, data.settings);
  assert.match(text, /剩余课时：4 节/);
  assert.doesNotMatch(text, /续课温馨提醒/);
});

test('legacy v1 round-trip retains its original shape without introducing the optional field', () => {
  const legacy = parseWorkspace(JSON.stringify(createWorkspace()));
  assert.equal(Object.hasOwn(legacy, 'studyLogsByStudent'), false);
  assert.deepEqual(parseWorkspace(JSON.stringify(legacy)), legacy);
});

test('v1 round-trip preserves logs for multiple students/days, including sparse and empty mappings', () => {
  const { data, student } = fixture();
  data.studyLogsByStudent[student.id].push(createDefaultStudyLog(student, '2026-12-09'));
  data.studyLogsByStudent[data.students[1].id].push(createDefaultStudyLog(data.students[1], date));
  assert.deepEqual(parseWorkspace(JSON.stringify(data)), data);
  data.studyLogsByStudent = {};
  assert.deepEqual(parseWorkspace(JSON.stringify(data)), data);
});

test('local save/reload persists complete logs without changing lesson balances or reports', () => {
  const { data } = fixture();
  let raw;
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: () => raw ?? null, setItem: (_key, value) => { raw = value; },
  } });
  try {
    assert.equal(saveWorkspace(data), null);
    assert.deepEqual(loadWorkspace(), { data, error: null });
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  }
});

test('malformed log fields, times, dates, tasks, tags, ownership and duplicate IDs/dates are rejected', () => {
  const mutations = [
    (d) => { d.studyLogsByStudent = null; },
    (d) => { d.studyLogsByStudent = []; },
    (d, s) => { d.studyLogsByStudent[s.id] = {}; },
    (d, s, l) => { d.studyLogsByStudent.unknown = [l]; },
    (d, s, l) => { l.studentId = 'unknown'; },
    (d, s, l) => { l.id = ''; },
    (d, s, l) => { l.note = null; },
    (d, s, l) => { l.date = '2026-02-30'; },
    (d, s, l) => { l.date = '2026-2-01'; },
    (d, s, l) => { l.checkInTime = '24:00'; },
    (d, s, l) => { l.checkOutTime = '20:60'; },
    (d, s, l) => { delete l.checkOutTime; },
    (d, s, l) => { l.focusTags = '独立高效'; },
    (d, s, l) => { l.focusTags = [1]; },
    (d, s, l) => { l.tasks = null; },
    (d, s, l) => { l.tasks = [null]; },
    (d, s, l) => { l.tasks[0].subject = 'unknown'; },
    (d, s, l) => { l.tasks[0].status = 'finished'; },
    (d, s, l) => { l.tasks[0].checkedByTeacher = 'true'; },
    (d, s, l) => { l.tasks[0].title = 123; },
    (d, s, l) => { l.tasks[0].id = ''; },
    (d, s, l) => { l.tasks.push({ ...l.tasks[0] }); },
    (d, s, l) => { d.studyLogsByStudent[s.id].push({ ...l, date: '2026-12-09' }); },
    (d, s, l) => { d.studyLogsByStudent[s.id].push({ ...l, id: 'other' }); },
  ];
  for (const mutate of mutations) {
    const { data, student, log } = fixture();
    mutate(data, student, log);
    assert.throws(() => parseWorkspace(JSON.stringify(data)), /Invalid study room history/, mutate.toString());
  }
});

test('cloud sync restores and uploads study logs while continuing to strip API keys', async (t) => {
  const { data: cloud } = fixture();
  let local = createWorkspace();
  local.settings.apiKey = 'local-secret';
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    requests.push(options);
    return { ok: true, json: async () => ({ ok: true, workspace: cloud, updatedAt: '2026-12-10T12:00:00Z' }) };
  });
  const sync = createWorkspaceSync({ code: 'QT-TEST', getWorkspace: () => local,
    restore: (next) => { local = next; }, onStatus: () => {} });
  t.after(() => sync.dispose());
  await sync.start();
  assert.deepEqual(local.studyLogsByStudent, cloud.studyLogsByStudent);
  local.studyLogsByStudent[local.students[0].id][0].note = '新的老师寄语';
  await sync.syncNow();
  assert.equal(requests[1].method, 'PUT');
  const sent = JSON.parse(requests[1].body).workspace;
  assert.deepEqual(sent.studyLogsByStudent, local.studyLogsByStudent);
  assert.equal(Object.hasOwn(sent.settings, 'apiKey'), false);
});
