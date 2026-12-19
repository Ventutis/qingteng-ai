import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const bundled = await build({
  stdin: { contents: "export * from './src/services/workspaceSync'; export { createWorkspace } from './src/data/storage';", resolveDir: process.cwd() },
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const { createWorkspaceSync, createWorkspace } = await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
);
const updatedAt = '2026-12-10T10:30:00.000Z';
const response = (workspace = null) => ({ ok: true, json: async () => ({ ok: true, workspace, updatedAt }) });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function setup(t, fetcher) {
  let workspace = createWorkspace();
  workspace.settings = { ...workspace.settings, activationCode: 'QT-LOCAL', apiKey: 'local-secret',
    planName: '工作室版', aiCreditsLeft: 37, hideWatermark: true };
  const statuses = [];
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, ...options });
    return fetcher(options, calls.length);
  });
  const sync = createWorkspaceSync({
    code: 'QT-LOCAL', getWorkspace: () => workspace,
    restore: (next) => { workspace = next; }, onStatus: (status) => statuses.push(status), debounceMs: 15,
  });
  t.after(() => sync.dispose());
  return { sync, calls, statuses, get: () => workspace,
    edit(name) { workspace = { ...workspace, settings: { ...workspace.settings, studioName: name } }; sync.changed(); } };
}

test('restores validated cloud data while preserving browser credentials and current entitlement', async (t) => {
  const cloud = createWorkspace();
  cloud.settings.studioName = '手机课堂';
  const state = setup(t, () => response(cloud));
  await state.sync.start();
  assert.equal(state.get().settings.studioName, '手机课堂');
  assert.equal(state.get().settings.activationCode, 'QT-LOCAL');
  assert.equal(state.get().settings.apiKey, 'local-secret');
  assert.equal(state.get().settings.planName, '工作室版');
  assert.equal(state.get().settings.aiCreditsLeft, 37);
  assert.equal(state.get().settings.hideWatermark, true);
  state.sync.changed();
  await pause(30);
  assert.equal(state.calls.length, 1);
  assert.deepEqual(state.statuses.at(-1), { state: 'synced', updatedAt });
});

test('cloud restore and immediate uploads preserve voice notes and mastery without deducting lessons', async (t) => {
  const cloud = createWorkspace();
  const report = cloud.reportsByStudent['stu-1'][0];
  report.isDraft = false;
  report.teacherVoiceNote = '今天主动检查并改正了符号错误。';
  report.mastery_status = 'mastered';
  const state = setup(t, () => response(cloud));
  await state.sync.start();
  assert.deepEqual(state.get().reportsByStudent, cloud.reportsByStudent);
  const restored = state.get().reportsByStudent['stu-1'][0];
  restored.mastery_status = 'pending';
  await state.sync.syncNow();
  const uploaded = JSON.parse(state.calls.at(-1).body).workspace;
  assert.equal(uploaded.reportsByStudent['stu-1'][0].mastery_status, 'pending');
  assert.equal(uploaded.reportsByStudent['stu-1'][0].teacherVoiceNote, report.teacherVoiceNote);
  assert.deepEqual(uploaded.students, cloud.students);
  assert.equal(uploaded.reportsByStudent['stu-1'][0].lessonDeducted, report.lessonDeducted);
  assert.equal(state.statuses.at(-1).state, 'synced');
});

test('empty cloud uploads local data without API key and debounces subsequent changes', async (t) => {
  const state = setup(t, () => response());
  await state.sync.start();
  assert.deepEqual(state.calls.map((call) => call.method), ['GET', 'PUT']);
  assert.equal(state.calls[1].body.includes('local-secret'), false);
  assert.equal(state.calls[1].headers['X-Activation-Code'], 'QT-LOCAL');
  state.edit('first');
  state.edit('latest');
  assert.equal(state.calls.length, 2);
  await pause(40);
  assert.equal(state.calls.length, 3);
  assert.equal(JSON.parse(state.calls[2].body).workspace.settings.studioName, 'latest');
  assert.equal(state.statuses.at(-1).state, 'synced');
});

test('invalid cloud data or a failed bootstrap never overwrites the cloud or local workspace', async (t) => {
  for (const answer of [response({ version: 99 }), { ok: false, json: async () => ({ ok: false, error: '停用' }) }]) {
    const state = setup(t, () => answer);
    const original = state.get();
    await state.sync.start();
    assert.equal(state.get(), original);
    state.edit('offline edit');
    await pause(30);
    assert.equal(state.calls.length, 1);
    assert.equal(state.statuses.at(-1).state, 'local');
    state.sync.dispose();
    t.mock.restoreAll();
  }
});

test('manual sync pulls remote changes when clean and immediately uploads when dirty', async (t) => {
  const cloud = createWorkspace();
  let remote = cloud;
  const state = setup(t, () => response(remote));
  await state.sync.start();
  remote = { ...cloud, settings: { ...cloud.settings, studioName: 'another device' } };
  await state.sync.syncNow();
  assert.equal(state.get().settings.studioName, 'another device');
  state.edit('local edit');
  await state.sync.syncNow();
  assert.deepEqual(state.calls.map((call) => call.method), ['GET', 'GET', 'PUT']);
  await pause(30);
  assert.equal(state.calls.length, 3);
});

test('edits during an in-flight upload are sent afterwards without overlapping writes', async (t) => {
  let finish;
  const state = setup(t, (_, count) => count === 2 ? new Promise((resolve) => { finish = resolve; }) : response());
  const started = state.sync.start();
  await pause(0);
  state.edit('newer while uploading');
  await pause(30);
  assert.equal(state.calls.length, 2);
  finish(response());
  await started;
  await pause(40);
  assert.equal(state.calls.length, 3);
  assert.equal(JSON.parse(state.calls[2].body).workspace.settings.studioName, 'newer while uploading');
  assert.equal(state.statuses.at(-1).state, 'synced');
});

test('failed upload keeps local edits and a manual retry sends them', async (t) => {
  const state = setup(t, (_, count) => {
    if (count === 2) throw new Error('offline');
    return response();
  });
  await state.sync.start();
  assert.equal(state.statuses.at(-1).state, 'local');
  await state.sync.syncNow();
  assert.deepEqual(state.calls.map((call) => call.method), ['GET', 'PUT', 'PUT']);
  assert.equal(state.statuses.at(-1).state, 'synced');
});

test('local changes during cloud download are not silently discarded', async (t) => {
  let finish;
  const state = setup(t, () => new Promise((resolve) => { finish = resolve; }));
  const started = state.sync.start();
  state.edit('keep my edit');
  finish(response(createWorkspace()));
  await started;
  assert.equal(state.get().settings.studioName, 'keep my edit');
  assert.equal(state.statuses.at(-1).state, 'local');
  assert.equal(state.calls.length, 1);
});

test('disposed activation sessions ignore delayed responses and cancel pending uploads', async (t) => {
  let finish;
  const state = setup(t, () => new Promise((resolve) => { finish = resolve; }));
  const original = state.get();
  const started = state.sync.start();
  state.sync.dispose();
  finish(response(createWorkspace()));
  await started;
  assert.equal(state.get(), original);
  assert.equal(state.calls[0].signal.aborted, true);
  assert.equal(state.calls.length, 1);
});

test('confirmed backup replacement uploads imported data without first restoring stale cloud data', async (t) => {
  const imported = createWorkspace();
  imported.settings.studioName = '导入的教学备份';
  const calls = [], statuses = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => { calls.push(options); return response(); });
  const sync = createWorkspaceSync({ code: 'QT-LOCAL', replaceCloud: true,
    getWorkspace: () => imported, restore: () => assert.fail('must not overwrite imported backup'),
    onStatus: (status) => statuses.push(status) });
  t.after(() => sync.dispose());
  await sync.start();
  assert.deepEqual(calls.map((call) => call.method), ['PUT']);
  assert.equal(JSON.parse(calls[0].body).workspace.settings.studioName, '导入的教学备份');
  assert.equal(statuses.at(-1).state, 'synced');
});
