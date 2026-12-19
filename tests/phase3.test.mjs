import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const bundle = await build({ stdin: { contents: `
  export * from './src/services/storageRepository';
  export * from './src/services/workspaceSync';
  export * from './src/data/storage';
  export * from './src/data/classBatch';
  export * from './src/data/backup';
  export * from './src/data/institutionDashboard';
  export * from './src/data/plans';
  export * from './src/data/studyRoom';
  export { InstitutionDashboardModal } from './src/components/InstitutionDashboardModal';
  export { StudentSidebar } from './src/components/StudentSidebar';
  export { PricingModal } from './src/components/PricingModal';
  export { StorageBackupModal } from './src/components/StorageBackupModal';
  export { createElement } from 'react';
  export { renderToStaticMarkup } from 'react-dom/server';
`, resolveDir: process.cwd() }, bundle: true, write: false, platform: 'node', format: 'cjs' });
const mod = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);
const { createStorageRepository, resolveConflict, createWorkspaceSync, createWorkspace, parseWorkspace, STORAGE_KEY, LAST_BACKUP_KEY,
  createBatchSession, createDefaultStudyLog, backupAssetSummary, buildInstitutionDashboard,
  getStudentLimit, getStudentLimitLabel, InstitutionDashboardModal, StudentSidebar, PricingModal, StorageBackupModal,
  createElement, renderToStaticMarkup } = mod.exports;
const render = (component, props) => renderToStaticMarkup(createElement(component, props));
const now = new Date('2026-12-11T12:00:00Z');
function memory() {
  const entries = new Map();
  return { getItem: (key) => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) };
}
function fixture() {
  const data = createWorkspace(), original = data.students[0], report = data.reportsByStudent[original.id][0];
  data.students = [0, 1, 2, 3].map((i) => ({ ...original, id: `s${i}`, name: `学生${i}`, remainingLessons: [2, 0, 8, 1][i], lastFeedbackDate: '暂无反馈' }));
  data.reportsByStudent = Object.fromEntries(data.students.map((student, i) => [student.id, [{ ...report,
    studentId: student.id, id: `r${i}`, isDraft: i !== 0, date: '2026-12-07', ...(i === 0 ? { classId: 'c1' } : {}) }]]));
  data.classGroups = [{ id: 'c1', name: '初三数学班', grade: '初三', subject: '数学', teacherName: '林老师', studentIds: ['s0', 's1'] },
    { id: 'c2', name: '冲刺班', grade: '初三', subject: '数学', teacherName: '陈老师', studentIds: ['s0', 's2'] },
    { id: 'empty', name: '新班', grade: '初三', subject: '数学', teacherName: '', studentIds: [] }];
  data.selectedStudentId = 's0'; data.selectedReportIds = { s0: 'r0' }; data.selectedClassId = 'c1';
  const session = createBatchSession('c1'); session.date = '2026-12-11';
  session.sharedMistakes[0].mistakeImage = 'data:image/png;base64,asset';
  data.batchSessionsByClass = { c1: session };
  data.studyLogsByStudent = { s0: [createDefaultStudyLog(data.students[0], '2026-12-11')] };
  return data;
}

test('repository stamps local saves without mutating caller and preserves v1 archives and all themes', () => {
  const storage = memory(), repo = createStorageRepository({ storage, now: () => now });
  for (const theme of ['emerald', 'navy', 'amber']) {
    const legacy = fixture(); legacy.theme = theme;
    assert.equal(parseWorkspace(JSON.stringify(legacy)).updatedAt, undefined);
    const saved = repo.saveLocal(legacy);
    assert.equal(saved.error, null); assert.equal(saved.data.updatedAt, now.toISOString());
    assert.equal(legacy.updatedAt, undefined);
    assert.deepEqual(repo.loadLocal().data, parseWorkspace(JSON.stringify(saved.data)));
  }
  for (const updatedAt of [null, 12, 'yesterday', '2026-12-11']) {
    assert.throws(() => parseWorkspace(JSON.stringify({ ...fixture(), updatedAt })));
  }
  const old = { ...fixture(), updatedAt: '2026-12-01T00:00:00.000Z' };
  assert.equal(repo.saveLocal(old, { preserveTimestamp: true }).data.updatedAt, old.updatedAt);
  storage.setItem(STORAGE_KEY, 'invalid');
  assert.ok(repo.loadLocal().error); assert.equal(storage.getItem(STORAGE_KEY), 'invalid');
});

test('full backup round trip retains classes, batch images, logs, themes, settings and history while retaining current entitlements', () => {
  const repo = createStorageRepository({ storage: memory(), now: () => now });
  const data = repo.saveLocal(fixture()).data;
  data.settings = { ...data.settings, studioName: '精品数学教室', apiKey: 'secret-key', activationCode: 'QT-SECRET', planName: '工作室版', hideWatermark: true };
  data.reportsByStudent.s0[0].mistakeImage = 'data:image/png;base64,history';
  const raw = repo.exportBackupPackage(data), current = createWorkspace().settings;
  assert.doesNotMatch(raw, /secret-key|QT-SECRET/);
  const restored = repo.importBackupPackage(raw, current);
  for (const key of ['classGroups', 'batchSessionsByClass', 'students', 'reportsByStudent', 'studyLogsByStudent', 'theme', 'updatedAt']) assert.deepEqual(restored[key], data[key], key);
  assert.equal(restored.settings.studioName, data.settings.studioName);
  assert.equal(restored.settings.planName, current.planName);
  assert.equal(restored.settings.activationCode, current.activationCode);
  assert.equal(backupAssetSummary(restored), '3 个班级 · 4 名学生 · 1 份历史反馈与错题');
  assert.throws(() => repo.importBackupPackage('{"version":2}', current));
});

test('backup reminder requires local saved feedback and becomes due exactly at seven days', () => {
  const storage = memory(), repo = createStorageRepository({ storage, now: () => now }), data = fixture();
  assert.equal(repo.shouldRemindBackup(createWorkspace(), now), false);
  assert.equal(repo.shouldRemindBackup(data, now), true);
  assert.equal(repo.recordBackupTimestamp(), true);
  assert.equal(repo.shouldRemindBackup(data, new Date(now.getTime() + 7 * 86400000 - 1)), false);
  assert.equal(repo.shouldRemindBackup(data, new Date(now.getTime() + 7 * 86400000)), true);
  data.settings.activationCode = 'QT-LEGACY';
  assert.equal(repo.shouldRemindBackup(data, new Date('2027-01-01')), false);
  data.settings.activationCode = '';
  storage.setItem(LAST_BACKUP_KEY, 'bad-date');
  assert.equal(repo.shouldRemindBackup(data, now), true);
  delete data.reportsByStudent.s0[0].isDraft;
  assert.equal(repo.shouldRemindBackup(data, now), true, 'saved legacy reports omit isDraft');
});

test('repository reports unavailable storage and reminders fail safely', () => {
  const repo = createStorageRepository({ storage: { getItem() { throw Error('denied'); }, setItem() { throw Error('quota'); } } });
  assert.ok(repo.loadLocal().error); assert.ok(repo.saveLocal(fixture()).error);
  assert.equal(repo.recordBackupTimestamp(), false);
  assert.equal(repo.shouldRemindBackup(fixture()), true);
});

test('timestamp conflicts select newer snapshot, local wins ties, legacy pairs remain cloud-first', () => {
  const legacy = fixture(), older = { ...fixture(), updatedAt: '2026-12-10T10:00:00Z' }, newer = { ...fixture(), updatedAt: now.toISOString() };
  assert.equal(resolveConflict(older, newer), newer); assert.equal(resolveConflict(newer, older), newer);
  assert.equal(resolveConflict(newer, { ...newer }), newer);
  assert.equal(resolveConflict(legacy, older), older); assert.equal(resolveConflict(older, legacy), older);
  const remoteLegacy = fixture(); assert.equal(resolveConflict(legacy, remoteLegacy), remoteLegacy);
});

test('cloud adapters are pluggable and synchronization respects local/remote timestamps', async () => {
  for (const localIsNewer of [true, false]) {
    let local = { ...fixture(), updatedAt: localIsNewer ? now.toISOString() : '2026-12-01T00:00:00Z' };
    const remote = { ...fixture(), updatedAt: '2026-12-10T00:00:00Z' };
    remote.settings.studioName = '云端教室';
    const calls = [];
    const repo = createStorageRepository({ storage: memory(), cloud: {
      async pull(credentials) { calls.push(['pull', credentials.code]); return { workspace: remote, updatedAt: remote.updatedAt }; },
      async push(data, credentials) { calls.push(['push', credentials.code, data]); return { workspace: null, updatedAt: now.toISOString() }; },
    } });
    const sync = createWorkspaceSync({ code: 'QT-LEGACY', repository: repo, getWorkspace: () => local, restore: (next) => { local = next; }, onStatus() {} });
    await sync.start(); sync.dispose();
    assert.deepEqual(calls.map(([method]) => method), localIsNewer ? ['pull', 'push'] : ['pull']);
    assert.equal(calls[0][1], 'QT-LEGACY');
    assert.equal(local.settings.studioName, localIsNewer ? fixture().settings.studioName : '云端教室');
  }
});

test('HTTP repository validates cloud data and never sends API keys', async (t) => {
  const repo = createStorageRepository(), data = fixture(); data.settings.apiKey = 'private-api-key';
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.equal(options.headers['X-Activation-Code'], 'QT-OLD');
    assert.doesNotMatch(options.body ?? '', /private-api-key/);
    return { ok: true, json: async () => ({ ok: true, workspace: data, updatedAt: now.toISOString() }) };
  });
  assert.equal((await repo.syncToCloud(data, { code: 'QT-OLD' })).updatedAt, now.toISOString());
  assert.deepEqual((await repo.pullFromCloud({ code: 'QT-OLD' })).workspace.classGroups, data.classGroups);
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ ok: true, workspace: { version: 99 }, updatedAt: now.toISOString() }) }));
  await assert.rejects(repo.pullFromCloud({ code: 'QT-OLD' }));
});

test('weekly dashboard excludes drafts, old/future reports, deduplicates students, and isolates class deliveries', () => {
  const data = fixture();
  data.reportsByStudent.s0.push({ ...data.reportsByStudent.s0[0], id: 'duplicate' });
  data.reportsByStudent.s1.push({ ...data.reportsByStudent.s1[0], id: 'old', isDraft: false, date: '2026-12-06' });
  data.reportsByStudent.s2.push({ ...data.reportsByStudent.s2[0], id: 'future', isDraft: false, date: '2026-12-12' });
  const before = structuredClone(data), result = buildInstitutionDashboard(data, now);
  assert.equal(result.startDate, '2026-12-07'); assert.equal(result.endDate, '2026-12-11');
  const [first, second, empty, unassigned] = result.classProgress;
  assert.equal(first.deliveredStudentsCount, 1); assert.equal(first.totalStudentsCount, 2); assert.equal(first.completionPercent, 50);
  assert.deepEqual(first.undeliveredStudents.map((s) => s.id), ['s1']);
  assert.equal(second.deliveredStudentsCount, 0); assert.equal(empty.completionPercent, 0);
  assert.equal(unassigned.group.name, '未分班学生'); assert.equal(unassigned.totalStudentsCount, 1);
  assert.deepEqual(data, before);
  delete data.reportsByStudent.s0[0].classId;
  assert.equal(buildInstitutionDashboard(data, now).classProgress[1].deliveredStudentsCount, 1);
  assert.equal(buildInstitutionDashboard(data, new Date('2026-12-14T12:00:00Z')).classProgress[0].deliveredStudentsCount, 0);
});

test('institution renewal queue spans all classes once per student and roles expose distinct priorities', () => {
  const data = fixture(), lecturer = buildInstitutionDashboard(data, now), assistant = buildInstitutionDashboard(data, now, 'assistant');
  assert.deepEqual(lecturer.renewalQueue.map((s) => [s.id, s.remainingLessons]), [['s1', 0], ['s3', 1], ['s0', 2]]);
  assert.equal(lecturer.renewalQueue[1].className, '未分班学生');
  assert.equal(lecturer.renewalQueue[2].className, '初三数学班、冲刺班');
  assert.equal(lecturer.renewalQueue[2].lastFeedbackDate, '2026-12-07');
  assert.equal(lecturer.summary.focus, 'delivery'); assert.equal(assistant.summary.focus, 'renewal');
  assert.equal(lecturer.recentMistakeHighlights.length, 1);
  assert.deepEqual(assistant.undeliveredStudents.map((s) => s.id), ['s0', 's1', 's2', 's3']);
  data.classGroups[0].studentIds.push('s3');
  assert.equal(buildInstitutionDashboard(data, now).classProgress.some((p) => p.group.name === '未分班学生'), false);
});

test('tier limits stay 3 / 50 / 200 internally and studio advertises 100+', () => {
  for (const [planName, cap, label] of [['免费体验版', 3, '3'], ['个体老师版', 50, '50'], ['工作室版', 200, '100+']]) {
    assert.equal(getStudentLimit(planName), cap); assert.equal(getStudentLimitLabel(planName), label);
    const data = fixture(); data.settings.planName = planName;
    const html = render(StudentSidebar, { students: data.students, selectedStudentId: 's0', settings: data.settings });
    assert.ok(html.includes(`4/${label}`));
    assert.equal(parseWorkspace(JSON.stringify(data)).settings.planName, planName);
  }
  const html = render(PricingModal, { settings: fixture().settings });
  for (const label of ['个人小班年费版', '小型机构工作室版', '限 50 名在读学生', '100+ 名在读学生', '¥599', '¥1999', '机构交付与续费看板']) assert.ok(html.includes(label), label);
});

test('dashboard and backup modals render accessible actions and a complete asset summary', () => {
  const data = fixture();
  const dashboard = render(InstitutionDashboardModal, { data });
  for (const text of ['主讲视图', '助教视图', '去批量交付', '发续费话术', '初三数学班', '未分班学生']) assert.ok(dashboard.includes(text));
  const backup = render(StorageBackupModal, { data, status: { state: 'local' }, storageError: null,
    repository: createStorageRepository({ storage: memory(), now: () => now }) });
  assert.match(backup, /立即导出完整备份包/); assert.ok(backup.includes(backupAssetSummary(data)));
});
