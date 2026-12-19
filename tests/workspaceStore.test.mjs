import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createWorkspaceStore, MAX_WORKSPACE_BYTES } from '../server/workspaceStore.mjs';
import { createCodeStore } from '../server/codeStore.mjs';
import { createServer } from '../server/index.mjs';

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'qingteng-workspaces-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const workspaceDir = path.join(directory, 'workspaces');
  return { directory, workspaceDir, store: createWorkspaceStore(workspaceDir) };
}

test('atomically saves and reloads complete snapshots, stripping API keys even from temporary files', (t) => {
  const { store, workspaceDir } = fixture(t);
  assert.deepEqual(store.load('QT-ONE'), { workspace: null, updatedAt: null });
  store.save('QT-ONE', { students: ['before'] });
  const workspace = { students: ['after'], settings: { apiKey: 'browser-secret', studioName: '老师' } };
  const rename = fs.renameSync;
  let renamed = false;
  t.mock.method(fs, 'renameSync', (source, target) => {
    assert.deepEqual(store.load('QT-ONE').workspace, { students: ['before'] });
    assert.equal(fs.readFileSync(source, 'utf8').includes('browser-secret'), false);
    assert.equal(path.dirname(source), path.dirname(target));
    rename(source, target);
    renamed = true;
  });
  const result = store.save('QT-ONE', workspace);
  assert.ok(renamed);
  assert.ok(Number.isFinite(Date.parse(result.updatedAt)));
  assert.deepEqual(createWorkspaceStore(workspaceDir).load(' qt-one '), {
    workspace: { students: ['after'], settings: { studioName: '老师' } }, updatedAt: result.updatedAt,
  });
  assert.equal(workspace.settings.apiKey, 'browser-secret');
  const hash = crypto.createHash('sha256').update('QT-ONE').digest('hex').slice(0, 32);
  assert.deepEqual(fs.readdirSync(workspaceDir), [`${hash}.json`]);
});

test('different activation codes have isolated snapshots', (t) => {
  const { store, workspaceDir } = fixture(t);
  store.save('QT-ONE', { students: ['one'] });
  store.save('QT-TWO', { students: ['two'] });
  assert.deepEqual(store.load('QT-ONE').workspace.students, ['one']);
  assert.deepEqual(store.load('QT-TWO').workspace.students, ['two']);
  assert.equal(fs.readdirSync(workspaceDir).length, 2);
});

test('failed rename preserves the old snapshot and removes the temporary file', (t) => {
  const { store, workspaceDir } = fixture(t);
  store.save('QT-ONE', { revision: 1 });
  t.mock.method(fs, 'renameSync', () => { throw new Error('disk failure'); });
  assert.throws(() => store.save('QT-ONE', { revision: 2 }), /disk failure/);
  assert.equal(store.load('QT-ONE').workspace.revision, 1);
  assert.equal(fs.readdirSync(workspaceDir).length, 1);
});

test('6 MB byte limit includes metadata and rejects oversized updates without changing the archive', (t) => {
  const { store, workspaceDir } = fixture(t);
  const overhead = Buffer.byteLength(JSON.stringify({ workspace: { text: '' }, updatedAt: new Date().toISOString() }));
  const workspace = { text: 'x'.repeat(MAX_WORKSPACE_BYTES - overhead) };
  store.save('QT-ONE', workspace);
  const file = path.join(workspaceDir, fs.readdirSync(workspaceDir)[0]);
  assert.equal(fs.statSync(file).size, MAX_WORKSPACE_BYTES);
  assert.throws(() => store.save('QT-ONE', { text: workspace.text + '中' }), { status: 413 });
  assert.deepEqual(store.load('QT-ONE').workspace, workspace);
  for (const invalid of [null, [], 'text', 42]) {
    assert.throws(() => store.save('QT-ONE', invalid), { status: 400 });
  }
});

test('HTTP workspace routes authenticate, validate, isolate and round-trip snapshots', async (t) => {
  const { store, directory, workspaceDir } = fixture(t);
  const codeStore = createCodeStore(path.join(directory, 'codes.json'));
  const [active, other, disabled] = codeStore.generateCodes('trial', 3);
  codeStore.updateCode(disabled.code, { disabled: true });
  // Exhausted AI credits do not block access to teaching records.
  codeStore.updateCode(active.code, { addCredits: -active.remainingCredits });
  const server = createServer({ codeStore, workspaceStore: store });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  const url = `http://127.0.0.1:${server.address().port}/api/workspace`;
  const request = (method, code, body) => fetch(url, {
    method, headers: { 'X-Activation-Code': code, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  for (const code of ['', 'QT-INVALID', disabled.code]) {
    for (const method of ['GET', 'PUT']) {
      const response = await request(method, code, method === 'PUT' ? { workspace: {} } : undefined);
      assert.equal(response.status, 403);
      assert.equal((await response.json()).ok, false);
    }
  }
  assert.equal(fs.existsSync(workspaceDir), false);
  assert.deepEqual(await (await request('GET', active.code)).json(), { ok: true, workspace: null, updatedAt: null });
  for (const body of [null, {}, { workspace: null }, { workspace: [] }, { workspace: 'invalid' }]) {
    assert.equal((await request('PUT', active.code, body)).status, 400);
  }
  const malformed = await fetch(url, { method: 'PUT', headers: { 'X-Activation-Code': active.code }, body: '{' });
  assert.equal(malformed.status, 400);
  const workspace = { students: ['mobile'], settings: { apiKey: 'private-key', studioName: '青藤' } };
  const saved = await (await request('PUT', active.code.toLowerCase(), { workspace })).json();
  assert.equal(saved.ok, true);
  const loaded = await (await request('GET', active.code)).json();
  assert.deepEqual(loaded, { ok: true, updatedAt: saved.updatedAt,
    workspace: { students: ['mobile'], settings: { studioName: '青藤' } } });
  assert.equal((await (await request('GET', other.code)).json()).workspace, null);
  assert.equal((await request('PUT', active.code, { workspace: { text: 'x'.repeat(MAX_WORKSPACE_BYTES) } })).status, 413);
  assert.deepEqual((await (await request('GET', active.code)).json()).workspace, loaded.workspace);
  codeStore.updateCode(active.code, { disabled: true });
  assert.equal((await request('GET', active.code)).status, 403);
  assert.equal((await request('PUT', active.code, { workspace: {} })).status, 403);
});
