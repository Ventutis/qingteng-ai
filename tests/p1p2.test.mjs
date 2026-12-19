import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const require = createRequire(import.meta.url);
const bundle = await build({ stdin: { contents: `
  export * from './src/data/storage';
  export * from './src/data/classBatch';
  export * from './src/data/mistakeBank';
  export * from './src/data/institutionDashboard';
  export * from './src/services/storageRepository';
  export { BatchClassWorkspace } from './src/components/BatchClassWorkspace';
  export { StudentSidebar } from './src/components/StudentSidebar';
  export { PricingModal } from './src/components/PricingModal';
  export { StorageBackupModal } from './src/components/StorageBackupModal';
`, resolveDir: process.cwd() }, bundle: true, write: false, platform: 'node', format: 'cjs', external: ['react', 'react-dom', 'react-dom/server'] });
const mod = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, mod, mod.exports);
const { createWorkspace, createBatchSession, createStudentOverride, applyPerformanceToPendingStudents, publishClassBatch,
  deductBatchLessons, filterLowLessonStudents, buildInstitutionDashboard, buildMistakeBank,
  createStorageRepository, LAST_BACKUP_KEY, LAST_BACKUP_REPORTS_KEY, parseWorkspace,
  BatchClassWorkspace, StudentSidebar, PricingModal, StorageBackupModal } = mod.exports;
const render = (component, props) => renderToStaticMarkup(React.createElement(component, props));
const noop = () => {};
const now = new Date('2026-12-12T12:00:00Z');
function memory() {
  const entries = new Map();
  return { getItem: (key) => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) };
}
function fixture(count = 4) {
  const data = createWorkspace(), original = data.students[0], report = data.reportsByStudent[original.id][0];
  data.students = Array.from({ length: count }, (_, i) => ({ ...original, id: `s${i}`, name: `学生${i}`, remainingLessons: [3, 2, 0, 4][i % 4] }));
  data.reportsByStudent = Object.fromEntries(data.students.map((student, i) => [student.id, [{ ...report, id: `r${i}`, studentId: student.id, isDraft: false }]]));
  data.selectedStudentId = 's0';
  data.selectedReportIds = { s0: 'r0' };
  data.classGroups = [{ id: 'c', name: '数学班', subject: '数学', grade: original.grade, teacherName: '老师', studentIds: data.students.map((s) => s.id) }];
  data.selectedClassId = 'c';
  return data;
}

test('baseline scores copy only to other pending members, preserve evidence, clear generated comments, and do not alias', () => {
  const data = fixture(), session = createBatchSession('c');
  session.studentOverrides = {
    s0: { ...createStudentOverride(), status: 'edited', performance: { focus: 1, standard: 2, interaction: 3, homework: 5 } },
    s1: { ...createStudentOverride(), commentGenerated: true, teacherComment: '旧生成点评', attended: false, teacherVoiceNote: '保留观察' },
    s2: { ...createStudentOverride(), status: 'edited', teacherComment: '已微调点评' },
    outside: { ...createStudentOverride(), teacherComment: '班外学生' },
  };
  const before = structuredClone(session);
  const next = applyPerformanceToPendingStudents(session, data.students, 's0');
  assert.deepEqual(session, before);
  assert.equal(next.studentOverrides.s0, session.studentOverrides.s0);
  assert.equal(next.studentOverrides.s2, session.studentOverrides.s2);
  assert.equal(next.studentOverrides.outside, session.studentOverrides.outside);
  for (const id of ['s1', 's3']) {
    assert.deepEqual(next.studentOverrides[id].performance, session.studentOverrides.s0.performance);
    assert.notEqual(next.studentOverrides[id].performance, session.studentOverrides.s0.performance);
    assert.equal(next.studentOverrides[id].status, 'pending');
  }
  assert.notEqual(next.studentOverrides.s1.performance, next.studentOverrides.s3.performance);
  assert.equal(next.studentOverrides.s1.commentGenerated, false);
  assert.equal(next.studentOverrides.s1.teacherComment, '');
  assert.equal(next.studentOverrides.s1.teacherVoiceNote, '保留观察');
  assert.equal(next.studentOverrides.s1.attended, false);
  const handwritten = { ...session, studentOverrides: { s1: { ...createStudentOverride(), teacherComment: '老师手写点评' } } };
  assert.equal(applyPerformanceToPendingStudents(handwritten, data.students, 's0').studentOverrides.s1.teacherComment, '老师手写点评');
  assert.equal(applyPerformanceToPendingStudents(session, data.students, 'outside'), session);
});

test('student progress badges and baseline shortcut reflect actual edited status and target availability', () => {
  const data = fixture(2), session = createBatchSession('c');
  data.batchSessionsByClass = { c: session };
  session.studentOverrides.s0 = { ...createStudentOverride(), status: 'edited' };
  const props = { data, onChange: noop, onOpenPricing: noop };
  let html = render(BatchClassWorkspace, props);
  assert.match(html, /已微调 1 \/ 2 人/);
  assert.match(html, /batch-edit-badge is-edited[^>]*>✓ 已微调/);
  assert.match(html, /待补充/);
  const shortcut = (text) => [...text.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)].find((b) => b[2].includes('将当前四维评分'));
  assert.doesNotMatch(shortcut(html)[1], /disabled/);
  session.studentOverrides.s1 = { ...createStudentOverride(), status: 'edited' };
  html = render(BatchClassWorkspace, props);
  assert.match(html, /已微调 2 \/ 2 人/);
  assert.match(shortcut(html)[1], /disabled/);
});

test('batch deduction immediately updates low-lesson filter and both dashboard renewal views without storage reload', () => {
  const data = fixture(), original = structuredClone(data.students);
  assert.deepEqual(filterLowLessonStudents(data.students).map((s) => s.id), ['s1', 's2']);
  const next = { ...data, students: deductBatchLessons(data.students, ['s0', 's1', 's2', 's0', 'missing']) };
  assert.deepEqual(data.students, original);
  assert.deepEqual(next.students.map((s) => s.remainingLessons), [2, 1, 0, 4]);
  assert.deepEqual(filterLowLessonStudents(next.students).map((s) => s.id), ['s0', 's1', 's2']);
  for (const role of ['lecturer', 'assistant']) {
    const rows = buildInstitutionDashboard(next, now, role).renewalQueue;
    assert.deepEqual(rows.map((s) => [s.id, s.remainingLessons]), [['s2', 0], ['s1', 1], ['s0', 2]]);
    assert.ok(rows.every((s) => s.className === '数学班'));
  }
  const html = render(StudentSidebar, { ...next, selectedStudentId: 's0', onOpenPricing: noop });
  assert.match(html, /低课时预警（≤2 课时）<span[^>]*>· 3/);
});

test('single formal and batch shared/personal/image-only mistakes archive together with distinct students and variants', () => {
  const data = fixture(3), group = data.classGroups[0], first = data.reportsByStudent.s0[0];
  data.reportsByStudent = { s0: [{ ...first, originalQuestion: 'ｘ ＝ ２', knowledgeTags: ['单人标签'], variants: [] }] };
  const session = createBatchSession(group.id);
  const question = { ...session.sharedMistakes[0], originalQuestion: 'x=2', errorCause: '计算错误', solutionSteps: ['检查计算'], knowledgeTags: ['共性标签', '共性标签'],
    variants: [{ id: 'v1', content: 'x = 3', title: '', answer: '', hint: '' }, { id: 'v2', content: 'ｘ＝３', title: '', answer: '', hint: '' }] };
  session.sharedMistakes = [question, { ...question, id: 'image-a', originalQuestion: '', mistakeImage: 'data:image/png;base64,A' }];
  session.studentOverrides.s1 = { ...createStudentOverride(), personalExtraMistake: { ...question, id: 'image-b', originalQuestion: '', mistakeImage: 'data:image/png;base64,B' } };
  let published = publishClassBatch(data, group, session, false);
  const before = JSON.stringify(published);
  const assets = buildMistakeBank(published.reportsByStudent, published.students, published.classGroups);
  assert.equal(assets.length, 3);
  const text = assets.find((a) => a.originalQuestion);
  assert.equal(text.errorStudentCount, 3);
  assert.equal(text.variants.length, 1);
  assert.deepEqual(new Set(text.knowledgeTags), new Set(['共性标签', '单人标签']));
  assert.deepEqual(text.classIds, ['c']);
  assert.equal(assets.find((a) => a.mistakeImage?.endsWith(',A')).errorStudentCount, 3);
  assert.equal(assets.find((a) => a.mistakeImage?.endsWith(',B')).errorStudentCount, 1);
  assert.equal(JSON.stringify(published), before);
  published = publishClassBatch(published, group, published.batchSessionsByClass.c, false);
  assert.equal(buildMistakeBank(published.reportsByStudent, published.students, published.classGroups).length, 3);
  const demo = publishClassBatch({ ...data, reportsByStudent: {} }, group, { ...session, generationMode: 'demo' }, false);
  assert.equal(buildMistakeBank(demo.reportsByStudent, demo.students, demo.classGroups).length, 0);
  assert.equal(parseWorkspace(JSON.stringify(published)).version, 1);
});

test('backup reminder adds the exact five-new-formal-ID threshold and export resets it immediately', () => {
  const storage = memory(), repo = createStorageRepository({ storage, now: () => now }), data = fixture(2);
  assert.equal(repo.recordBackupTimestamp(data), true);
  assert.deepEqual(JSON.parse(storage.getItem(LAST_BACKUP_REPORTS_KEY)), ['r0', 'r1']);
  assert.equal(storage.getItem(LAST_BACKUP_KEY), now.toISOString());
  assert.equal(repo.getUnbackedReportCount(data), 0);
  const report = data.reportsByStudent.s0[0];
  data.reportsByStudent.s0.push({ ...report, id: 'draft', isDraft: true });
  for (let i = 1; i <= 5; i++) {
    data.reportsByStudent.s0.push({ ...report, id: `new${i}`, isDraft: i === 5 ? undefined : false });
    assert.equal(repo.getUnbackedReportCount(data), i);
    assert.equal(repo.shouldRemindBackup(data, now), i >= 5);
  }
  const html = render(StorageBackupModal, { data, repository: repo, status: { state: 'local' }, onClose: noop });
  assert.match(html, /累计新增 5 份正式反馈/);
  assert.equal(repo.recordBackupTimestamp(data), true);
  assert.equal(repo.getUnbackedReportCount(data), 0);
  assert.equal(repo.shouldRemindBackup(data, now), false);
  assert.equal(repo.shouldRemindBackup(data, new Date(+now + 7 * 86400000)), true);
  assert.doesNotMatch(render(StorageBackupModal, { data, repository: repo, status: { state: 'local' }, onClose: noop }), /立即导出完整备份包/);
  assert.ok(!JSON.parse(storage.getItem(LAST_BACKUP_REPORTS_KEY)).includes('draft'));
});

test('backup count uses IDs across students, handles legacy calls and corrupt metadata, and gates activated workspaces', () => {
  const storage = memory(), repo = createStorageRepository({ storage, now: () => now }), data = fixture(5);
  assert.equal(repo.getUnbackedReportCount(data), 5);
  repo.recordBackupTimestamp();
  assert.equal(repo.getUnbackedReportCount(data), 5, 'timestamp-only callers cannot confirm which reports were backed up');
  assert.equal(repo.shouldRemindBackup(data), true);
  for (const invalid of ['bad-json', '{}', 'null', '[1]']) {
    storage.setItem(LAST_BACKUP_REPORTS_KEY, invalid);
    assert.equal(repo.getUnbackedReportCount(data), 5);
  }
  repo.recordBackupTimestamp(data);
  data.reportsByStudent.s0[0].teacherComment = '修改已有报告';
  assert.equal(repo.getUnbackedReportCount(data), 0);
  data.reportsByStudent.s0[0].id = 'replacement';
  assert.equal(repo.getUnbackedReportCount(data), 1, 'equal report counts do not hide replacement IDs');
  const savedIds = storage.getItem(LAST_BACKUP_REPORTS_KEY);
  repo.recordBackupTimestamp();
  assert.equal(storage.getItem(LAST_BACKUP_REPORTS_KEY), savedIds);
  data.settings.activationCode = 'QT-PAID';
  assert.equal(repo.getUnbackedReportCount(data), 0);
  assert.equal(repo.shouldRemindBackup(data, new Date('2028-01-01')), false);
  data.settings.activationCode = '';
  const denied = createStorageRepository({ storage: { getItem() { throw Error('denied'); }, setItem() { throw Error('quota'); } } });
  assert.equal(denied.getUnbackedReportCount(data), 5);
  assert.equal(denied.recordBackupTimestamp(data), false);
});

test('pricing reason is optional and contextual banner explains the two tiers and free previews', () => {
  const props = { settings: fixture().settings, onUpdateSettings: noop, onRedeemed: noop, onClose: noop };
  const html = render(PricingModal, { ...props, upgradePrompt: '已达到学生上限' });
  for (const text of ['已达到学生上限', '¥599/年 · 50 名学生', '¥1999/年 · 100+ 名学生', '主讲 / 助教', '晚托伴学核销', '首月体验卡']) assert.ok(html.includes(text));
  assert.ok(!render(PricingModal, props).includes('已达到学生上限'));
});
