import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createConfigStore, MAX_QR_BYTES } from '../server/configStore.mjs';
import { createCodeStore } from '../server/codeStore.mjs';

process.env.ADMIN_SECRET = 'config-test-admin';
const { createServer } = await import('../server/index.mjs');

function fixture(t, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qingteng-config-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'data', 'config.json');
  return { dir, file, store: createConfigStore(undefined, { ...env, CONFIG_FILE: file }) };
}
async function listen(t, server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}`;
}
async function serverFixture(t, env = {}) {
  const f = fixture(t, env);
  const codes = createCodeStore(path.join(f.dir, 'codes.json'));
  const url = await listen(t, createServer({ configStore: f.store, codeStore: codes }));
  const admin = (endpoint = '/api/admin/config', method = 'GET', body) => fetch(url + endpoint, {
    method, headers: { 'X-Admin-Secret': process.env.ADMIN_SECRET, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { ...f, codes, url, admin };
}

test('config atomically persists with 0600 permissions, reloads, and keeps previous file on rename failure', (t) => {
  const { store, file } = fixture(t);
  assert.deepEqual(store.loadConfig(), {});
  store.updateConfig({ openaiModel: 'saved-model', supportWechatId: ' support ', freeTrialLimit: 0 });
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['config.json']);
  const saved = fs.readFileSync(file, 'utf8');
  assert.equal(createConfigStore(file, {}).getEffectiveConfig().supportWechatId, 'support');
  assert.equal(createConfigStore(file, {}).getEffectiveConfig().freeTrialLimit, 0);
  const rename = t.mock.method(fs, 'renameSync', (tmp, destination) => {
    assert.equal(destination, file);
    assert.equal(fs.statSync(tmp).mode & 0o777, 0o600);
    assert.equal(fs.readFileSync(file, 'utf8'), saved);
    assert.equal(JSON.parse(fs.readFileSync(tmp)).openaiModel, 'next-model');
    throw new Error('simulated disk failure');
  });
  assert.throws(() => store.updateConfig({ openaiModel: 'next-model' }), /simulated/);
  rename.mock.restore();
  assert.equal(fs.readFileSync(file, 'utf8'), saved);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['config.json']);
});

test('saved fields override dynamic environment defaults without persisting inherited defaults', (t) => {
  const { file } = fixture(t);
  const env = { OPENAI_API_KEY: ' env-key-1234 ', OPENAI_BASE_URL: 'https://example.com/v1/',
    OPENAI_MODEL: 'env-model', SUPPORT_EMAIL: ' help@example.com ', FREE_TRIAL_LIMIT: '4' };
  const store = createConfigStore(file, env);
  assert.equal(store.getEffectiveConfig().openaiBaseUrl, 'https://example.com/v1');
  assert.equal(store.getEffectiveConfig().supportEmail, 'help@example.com');
  store.updateConfig({ supportEmail: '', openaiModel: 'saved-model', freeTrialLimit: 0 });
  assert.equal(store.getEffectiveConfig().supportEmail, '');
  assert.equal(store.getEffectiveConfig().freeTrialLimit, 0);
  assert.equal(store.getEffectiveConfig().openaiApiKey, 'env-key-1234');
  assert.equal(store.loadConfig().openaiApiKey, undefined);
  env.OPENAI_API_KEY = 'updated-env-key';
  env.OPENAI_MODEL = 'new-env-model';
  assert.equal(store.getEffectiveConfig().openaiApiKey, 'updated-env-key');
  assert.equal(store.getEffectiveConfig().openaiModel, 'saved-model');
  for (const invalid of ['bad', '-1', '1.5']) {
    assert.equal(createConfigStore(path.join(path.dirname(file), 'missing.json'), { FREE_TRIAL_LIMIT: invalid }).getEffectiveConfig().freeTrialLimit, 10);
  }
});

test('API keys are masked, preserved on blank or omitted updates, and explicitly cleared over environment fallback', (t) => {
  const { store, file } = fixture(t, { OPENAI_API_KEY: 'environment-secret-1234' });
  assert.equal(store.getAdminSafeConfig().maskedApiKey, 'sk-****1234');
  for (const update of [{}, { openaiApiKey: '' }, { openaiApiKey: '   ' }]) {
    const safe = store.updateConfig(update);
    assert.equal(safe.hasApiKey, true);
    assert.equal(Object.hasOwn(safe, 'openaiApiKey'), false);
    assert.doesNotMatch(JSON.stringify(safe), /environment-secret/);
    assert.equal(store.getEffectiveConfig().openaiApiKey, 'environment-secret-1234');
  }
  store.updateConfig({ openaiApiKey: 'sk-saved-secret-5678' });
  store.updateConfig({ supportWechatId: 'wechat', openaiApiKey: '' });
  assert.equal(store.getEffectiveConfig().openaiApiKey, 'sk-saved-secret-5678');
  assert.equal(store.getAdminSafeConfig().maskedApiKey, 'sk-****5678');
  const safe = store.updateConfig({ clearApiKey: true, openaiApiKey: 'ignored' });
  assert.equal(safe.hasApiKey, false);
  assert.equal(safe.maskedApiKey, '');
  assert.equal(createConfigStore(file, { OPENAI_API_KEY: 'env-key' }).getEffectiveConfig().openaiApiKey, '');
  store.updateConfig({ openaiApiKey: 'tiny' });
  assert.equal(store.getAdminSafeConfig().maskedApiKey, '****');
});

test('validates QR schemes, base64 and size plus runtime types without partially saving', (t) => {
  const { store, file } = fixture(t);
  for (const qr of ['', 'https://example.com/qr.png', 'http://localhost:1234/qr.png', 'data:image/png;base64,aGVsbG8=']) {
    store.updateConfig({ supportQrUrl: qr });
    assert.equal(store.getEffectiveConfig().supportQrUrl, qr);
  }
  const saved = fs.readFileSync(file, 'utf8');
  for (const supportQrUrl of ['javascript:alert(1)', 'file:///qr.png', 'https://', 'data:text/html;base64,aGVsbG8=',
    'data:image/png;base64,!!!', 'data:image/png;base64,' + 'A'.repeat(MAX_QR_BYTES), 12]) {
    assert.throws(() => store.updateConfig({ supportWechatId: 'do-not-save', supportQrUrl }), { status: 400 });
    assert.equal(fs.readFileSync(file, 'utf8'), saved);
  }
  for (const update of [null, [], { openaiApiKey: {} }, { clearApiKey: 'true' }, { freeTrialLimit: -1 },
    { freeTrialLimit: 1.2 }, { freeTrialLimit: '5' }, { openaiBaseUrl: 'file:///tmp' }, { openaiBaseUrl: 'https://user:secret@example.com' }]) {
    assert.throws(() => store.updateConfig(update), { status: 400 });
  }
  store.updateConfig({ unknownSecret: 'never-saved', openaiBaseUrl: '', openaiModel: '' });
  assert.equal(store.loadConfig().unknownSecret, undefined);
  assert.equal(store.getEffectiveConfig().openaiModel, 'gpt-4o-mini');
});

test('config and test endpoints reject missing/wrong admin secrets without writes or upstream calls', async (t) => {
  const { url, file } = await serverFixture(t);
  for (const [endpoint, method] of [['/api/admin/config', 'GET'], ['/api/admin/config', 'PUT'], ['/api/admin/test-llm', 'POST']]) {
    for (const secret of ['', 'wrong-secret']) {
      const response = await fetch(url + endpoint, { method, headers: { 'X-Admin-Secret': secret, Origin: 'https://www.haozhujiao.com' } });
      assert.equal(response.status, 401);
      assert.equal(response.headers.get('access-control-allow-origin'), null);
    }
  }
  assert.equal(fs.existsSync(file), false);
});

test('PUT immediately reflects public settings in health, preserves secrets, and limits CORS to health allowlist', async (t) => {
  const { url, admin, store } = await serverFixture(t, { OPENAI_API_KEY: 'env-private-1234' });
  const updates = { supportWechatId: 'live-wechat', supportEmail: 'live@example.com',
    supportQrUrl: 'data:image/png;base64,aGVsbG8=', icpBeian: '苏ICP备测试号', freeTrialLimit: 7,
    openaiApiKey: 'sk-live-private-5678', openaiModel: 'live-model' };
  const response = await admin('/api/admin/config', 'PUT', updates);
  assert.equal(response.status, 200);
  const safe = await response.json();
  assert.equal(safe.config.hasApiKey, true);
  assert.equal(safe.config.maskedApiKey, 'sk-****5678');
  assert.equal(Object.hasOwn(safe.config, 'openaiApiKey'), false);
  assert.deepEqual(await (await admin()).json(), safe);
  for (const [origin, allowed] of [['https://www.haozhujiao.com', true], ['http://localhost:5173', true],
    ['http://localhost', true], ['https://www.haozhujiao.com.evil.test', false], ['http://localhost:5173.evil.test', false],
    ['http://www.haozhujiao.com', false], ['https://localhost:5173', false], ['null', false]]) {
    const health = await fetch(url + '/api/health', { headers: { Origin: origin } });
    assert.equal(health.headers.get('access-control-allow-origin'), allowed ? origin : null);
    assert.equal(health.headers.get('vary'), 'Origin');
    const data = await health.json();
    for (const field of ['supportWechatId', 'supportEmail', 'supportQrUrl', 'icpBeian', 'freeTrialLimit']) assert.equal(data[field], updates[field]);
    assert.equal(data.llmConfigured, true);
    assert.doesNotMatch(JSON.stringify(data), /private|openaiApiKey|live-model/);
  }
  const noCors = await fetch(url + '/api/health', { method: 'OPTIONS', headers: { Origin: 'https://www.haozhujiao.com' } });
  assert.equal(noCors.headers.get('access-control-allow-origin'), null);
  assert.equal((await admin('/api/admin/config', 'PUT', { supportQrUrl: 'javascript:alert(1)' })).status, 400);
  assert.equal(store.getEffectiveConfig().supportQrUrl, updates.supportQrUrl);
  assert.equal((await admin('/api/admin/config', 'PUT', null)).status, 400);
  const malformed = await fetch(url + '/api/admin/config', { method: 'PUT', headers: { 'X-Admin-Secret': process.env.ADMIN_SECRET }, body: '{' });
  assert.equal(malformed.status, 400);
  await admin('/api/admin/config', 'PUT', { openaiApiKey: '', supportQrUrl: '', supportEmail: '', clearApiKey: true });
  const health = await (await fetch(url + '/api/health')).json();
  assert.equal(health.llmConfigured, false);
  assert.equal(health.supportQrUrl, '');
  assert.equal(health.supportEmail, '');
});

test('live changes reach both analysis routes and test-llm, temporary overrides never persist or consume credits', async (t) => {
  const requests = [];
  let status = 200;
  let reply = '连接成功。';
  const upstream = await listen(t, http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    requests.push({ path: req.url, authorization: req.headers.authorization, body: JSON.parse(raw) });
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(status === 200 ? JSON.stringify({ choices: [{ message: { content: reply } }] }) : 'secret-provider-diagnostic');
  }));
  const { admin, url, store, codes } = await serverFixture(t);
  assert.equal((await admin('/api/admin/test-llm', 'POST', {})).status, 400);
  await admin('/api/admin/config', 'PUT', { openaiBaseUrl: upstream + '/v1/', openaiModel: 'saved-model', openaiApiKey: 'saved-private-key', freeTrialLimit: 0 });
  let response = await admin('/api/admin/test-llm', 'POST', {});
  let result = await response.json();
  assert.equal(result.ok, true);
  assert.equal(result.reply, reply);
  assert.equal(result.model, 'saved-model');
  assert.ok(result.latencyMs >= 0);
  assert.equal(requests.at(-1).authorization, 'Bearer saved-private-key');
  assert.equal(requests.at(-1).path, '/v1/chat/completions');
  reply = 'override-private-key';
  result = await (await admin('/api/admin/test-llm', 'POST', { openaiBaseUrl: upstream + '/override', openaiModel: 'override-model', openaiApiKey: 'override-private-key' })).json();
  assert.equal(result.model, 'override-model');
  assert.equal(result.reply, '[已隐藏]');
  assert.equal(requests.at(-1).path, '/override/chat/completions');
  assert.equal(requests.at(-1).authorization, 'Bearer override-private-key');
  assert.equal(store.getEffectiveConfig().openaiModel, 'saved-model');
  assert.deepEqual(codes.readData().freeTrials, {});
  status = 401;
  response = await admin('/api/admin/test-llm', 'POST', {});
  assert.equal(response.status, 502);
  assert.doesNotMatch(JSON.stringify(await response.json()), /secret-provider|private-key/);
  status = 200;
  reply = null;
  assert.equal((await admin('/api/admin/test-llm', 'POST', {})).status, 502);
  const analyze = (endpoint, body) => fetch(url + endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Id': 'live-device' }, body: JSON.stringify(body) });
  const essay = { level: '中考', essayText: 'I love reading.' };
  for (const [endpoint, body] of [['/api/analyze', {}], ['/api/analyze-essay', essay]]) {
    assert.equal((await analyze(endpoint, body)).status, 402);
  }
  await admin('/api/admin/config', 'PUT', { freeTrialLimit: 2, openaiModel: 'new-live-model', openaiApiKey: 'new-live-key', openaiBaseUrl: upstream + '/new' });
  reply = JSON.stringify({ teacherComment: '老师点评' });
  assert.equal((await (await analyze('/api/analyze', {})).json()).mode, 'llm');
  reply = JSON.stringify({ totalScore: 12, maxScore: 15, dimensionScores: { content: 5, grammar: 4, expression: 3 }, corrections: [], upgrades: [], polishedEssay: 'I love reading.', parentComment: '请老师复核' });
  assert.equal((await (await analyze('/api/analyze-essay', essay)).json()).mode, 'llm');
  for (const req of requests.slice(-2)) {
    assert.equal(req.body.model, 'new-live-model');
    assert.equal(req.authorization, 'Bearer new-live-key');
    assert.equal(req.path, '/new/chat/completions');
  }
  assert.equal((await analyze('/api/analyze', {})).status, 402);
  await admin('/api/admin/config', 'PUT', { clearApiKey: true, freeTrialLimit: 3 });
  assert.equal((await (await analyze('/api/analyze', {})).json()).mode, 'demo');
  assert.equal((await (await admin('/api/admin/overview')).json()).llmConfigured, false);
});
