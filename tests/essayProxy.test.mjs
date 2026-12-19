import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createCodeStore } from '../server/codeStore.mjs';
import { createConfigStore } from '../server/configStore.mjs';

// Explicitly isolate test configuration from any developer credentials or quota settings.
process.env.OPENAI_API_KEY = '';
process.env.FREE_TRIAL_LIMIT = '2';
const { createServer } = await import('../server/index.mjs');
const essay = { student: { name: '林晓', grade: '初三' }, level: '中考', topic: 'Reading', essayText: 'I enjoy reading books.' };

async function listen(t, server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

async function fixture(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qingteng-essay-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = createCodeStore(path.join(dir, 'codes.json'));
  const url = await listen(t, createServer({ codeStore: store, configStore: createConfigStore(path.join(dir, 'config.json')), ...options }));
  const request = (body = essay, endpoint = '/api/analyze-essay', clientId = 'essay-device') => fetch(url + endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Id': clientId }, body: JSON.stringify(body),
  });
  return { store, request, url };
}

test('essay demo mode consumes one activation credit and shares the quota with mistake analysis', async (t) => {
  const { store, request } = await fixture(t);
  const [code] = store.generateCodes('trial', 1);
  const response = await request({ ...essay, activationCode: ` ${code.code.toLowerCase()} ` });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, mode: 'demo', quota: {
    ok: true, remainingCredits: 59, planName: '个体老师版', hideWatermark: true,
  } });
  const second = await request({ activationCode: code.code }, '/api/analyze');
  assert.equal((await second.json()).quota.remainingCredits, 58);
  assert.equal(store.lookupCode(code.code).usedCount, 2);
});

test('free trial is shared across both routes, blocks at its limit, and isolates client IDs', async (t) => {
  const { request, store } = await fixture(t);
  assert.equal((await (await request(essay)).json()).quota.remainingCredits, 1);
  assert.equal((await (await request({}, '/api/analyze')).json()).quota.remainingCredits, 0);
  const exhausted = await request(essay);
  assert.equal(exhausted.status, 402);
  assert.match((await exhausted.json()).error, /免费体验额度/);
  assert.equal((await (await request(essay, '/api/analyze-essay', 'another-device')).json()).quota.remainingCredits, 1);
  assert.equal(store.readData().freeTrials['essay-device'], 2);
});

test('invalid, disabled and exhausted activation codes cannot fall back to demo or free quota', async (t) => {
  const { store, request } = await fixture(t);
  const [disabled, exhausted] = store.generateCodes('trial', 2);
  store.updateCode(disabled.code, { disabled: true });
  store.updateCode(exhausted.code, { addCredits: -60 });
  for (const [activationCode, status] of [['QT-INVALID', 403], [disabled.code, 403], [exhausted.code, 402]]) {
    for (const endpoint of ['/api/analyze-essay', '/api/analyze']) {
      const response = await request({ ...essay, activationCode }, endpoint);
      assert.equal(response.status, status);
      const data = await response.json();
      assert.equal(data.ok, false);
      assert.match(data.error, /激活码/);
      assert.equal(data.mode, undefined);
    }
  }
  assert.deepEqual(store.readData().freeTrials, {});
  assert.equal(store.lookupCode(disabled.code).usedCount, 0);
  assert.equal(store.lookupCode(exhausted.code).usedCount, 0);
});

test('invalid essay inputs and malformed JSON are rejected without charging credits', async (t) => {
  const { store, request, url } = await fixture(t);
  for (const input of [null, {}, { ...essay, level: '大学' }, { ...essay, essayText: '' },
    { ...essay, essayText: '没有英文' }, { ...essay, essayText: 'x'.repeat(8001) },
    { ...essay, topic: 'x'.repeat(161) }, { ...essay, topic: {} }]) {
    assert.equal((await request(input)).status, 400);
  }
  assert.equal((await fetch(url + '/api/analyze-essay', { method: 'POST', body: '{' })).status, 400);
  assert.deepEqual(store.readData().freeTrials, {});
});

test('configured upstream receives strict grading instructions and returns validated 15/25-point results', async (t) => {
  const previous = { key: process.env.OPENAI_API_KEY, base: process.env.OPENAI_BASE_URL, model: process.env.OPENAI_MODEL };
  t.after(() => {
    for (const [key, value] of Object.entries({ OPENAI_API_KEY: previous.key, OPENAI_BASE_URL: previous.base, OPENAI_MODEL: previous.model })) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });
  let reply;
  let upstreamStatus = 200;
  const requests = [];
  const upstream = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push({ body: JSON.parse(body), url: req.url, authorization: req.headers.authorization });
    res.writeHead(upstreamStatus, { 'Content-Type': 'application/json' });
    res.end(upstreamStatus === 200 ? JSON.stringify({ choices: [{ message: { content: reply } }] }) : 'private provider diagnostic');
  });
  const upstreamUrl = await listen(t, upstream);
  process.env.OPENAI_API_KEY = 'test-only-key';
  process.env.OPENAI_BASE_URL = upstreamUrl + '/v1/';
  process.env.OPENAI_MODEL = 'test-model';
  const { store, request } = await fixture(t);
  const [code] = store.generateCodes('trial', 1);
  for (const [level, maxScore, dimensionScores] of [
    ['中考', 15, { content: 5, grammar: 4, expression: 3 }],
    ['高考', 25, { content: 9, grammar: 7, expression: 6 }],
  ]) {
    const result = { totalScore: Object.values(dimensionScores).reduce((a, b) => a + b), maxScore, dimensionScores,
      corrections: [], upgrades: [], polishedEssay: essay.essayText, parentComment: '林晓表达清楚，请老师复核后分享。' };
    reply = JSON.stringify(result);
    const response = await request({ ...essay, level, activationCode: code.code });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.mode, 'llm');
    assert.deepEqual(data.result, result);
    assert.equal(data.quota.remainingCredits, 60 - requests.length);
    const sent = requests.at(-1);
    assert.equal(sent.url, '/v1/chat/completions');
    assert.equal(sent.authorization, 'Bearer test-only-key');
    assert.equal(sent.body.model, 'test-model');
    assert.equal(sent.body.response_format.type, 'json_object');
    assert.ok(sent.body.messages[0].content.includes(`${level}英语作文${maxScore}分制`));
    assert.equal(JSON.parse(sent.body.messages[1].content).essayText, essay.essayText);
  }
  for (const malformed of ['not json', '{}', JSON.stringify({ totalScore: 99, maxScore: 15 }),
    JSON.stringify({ totalScore: 12, maxScore: 15, dimensionScores: { content: 5, grammar: 4, expression: 3 }, corrections: [{}], upgrades: [], polishedEssay: 'Essay', parentComment: '点评' })]) {
    reply = malformed;
    const response = await request({ ...essay, activationCode: code.code });
    assert.equal(response.status, 502);
    assert.equal((await response.json()).ok, false);
  }
  upstreamStatus = 429;
  const failure = await request({ ...essay, activationCode: code.code });
  assert.equal(failure.status, 502);
  assert.doesNotMatch(JSON.stringify(await failure.json()), /private provider|test-only-key/);
  const calls = requests.length;
  const denied = await request({ ...essay, activationCode: 'invalid' });
  assert.equal(denied.status, 403);
  assert.equal(requests.length, calls);
  assert.equal(store.lookupCode(code.code).usedCount, calls);
});

test('mistake proxy forwards optional teacher observations with fusion and LaTeX instructions', async (t) => {
  const previous = { OPENAI_API_KEY: process.env.OPENAI_API_KEY, OPENAI_BASE_URL: process.env.OPENAI_BASE_URL };
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });
  const requests = [];
  const upstream = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push(JSON.parse(body));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ teacherComment: '保留真实课堂细节。' }) } }] }));
  });
  process.env.OPENAI_API_KEY = 'test-only-key';
  process.env.OPENAI_BASE_URL = await listen(t, upstream);
  const { request } = await fixture(t);
  for (const teacherVoiceNote of [undefined, '今天主动画图检查答案，还耐心讲给同桌听。']) {
    const response = await request({ student: essay.student, subject: '数学', mistakeText: '求 $x^2=4$ 的解',
      mistakeImage: 'data:image/png;base64,fixture', teacherVoiceNote }, '/api/analyze');
    assert.equal(response.status, 200);
    assert.equal((await response.json()).mode, 'llm');
    const messages = requests.at(-1).messages;
    assert.match(messages[0].content, /teacherComment 的核心骨架/);
    assert.match(messages[0].content, /保留老师真诚的语气与具体表扬点/);
    assert.match(messages[0].content, /严格禁止.*该生表现优秀、再接再厉/);
    assert.match(messages[0].content, /LaTeX/);
    assert.ok(messages[1].content[0].text.includes(teacherVoiceNote || '未填写'));
    assert.equal(messages[1].content[1].image_url.url, 'data:image/png;base64,fixture');
  }
});

test('health publishes support configuration, never secrets, and frontend aliases serve HTML', async (t) => {
  const fields = ['SUPPORT_WECHAT_ID', 'SUPPORT_EMAIL', 'SUPPORT_QR_URL', 'ICP_BEIAN'];
  const previous = Object.fromEntries(fields.map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });
  process.env.SUPPORT_WECHAT_ID = ' qingteng-support ';
  process.env.SUPPORT_EMAIL = ' support@example.com ';
  process.env.ICP_BEIAN = ' 苏ICP备测试号 ';
  process.env.SUPPORT_QR_URL = 'https://www.haozhujiao.com/support.png';
  const frontendDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qingteng-frontend-'));
  t.after(() => fs.rmSync(frontendDir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(frontendDir, 'index.html'), '<!doctype html><html><body><div id="root"></div></body></html>');
  const { url } = await fixture(t, { frontendDir });
  const health = await (await fetch(url + '/api/health')).json();
  assert.deepEqual(health, { ok: true, llmConfigured: false, freeTrialLimit: 2, supportWechatId: 'qingteng-support', supportEmail: 'support@example.com', icpBeian: '苏ICP备测试号', supportQrUrl: 'https://www.haozhujiao.com/support.png' });
  process.env.SUPPORT_QR_URL = 'javascript:alert(1)';
  assert.equal((await (await fetch(url + '/api/health')).json()).supportQrUrl, '');
  for (const field of fields) delete process.env[field];
  assert.deepEqual(await (await fetch(url + '/api/health')).json(), {
    ok: true, llmConfigured: false, freeTrialLimit: 2, supportWechatId: '', supportEmail: '', supportQrUrl: '', icpBeian: '',
  });
  for (const route of ['/app', '/privacy', '/terms']) {
    const response = await fetch(url + route);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/html/);
    assert.match(await response.text(), /id="root"/);
  }
  const response = await fetch(url + '/api/redeem', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: 'QT-DEMO-2026' }) });
  assert.equal(response.status, 404);
});
