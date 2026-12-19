import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCodeStore } from '../server/codeStore.mjs';

function makeTempStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qingteng-codes-'));
  const file = path.join(dir, 'codes.json');
  return { store: createCodeStore(file), dir, file };
}

test('generates, looks up, and consumes seed & trial activation codes accurately', () => {
  const { store, dir } = makeTempStore();
  try {
    const [created] = store.generateCodes('seed', 1, '视频号第1位-李老师');
    assert.match(created.code, /^QT-SEED-[0-9A-F]{4}-[0-9A-F]{4}$/);
    assert.equal(created.remainingCredits, 100);
    assert.equal(created.usedCount, 0);

    const found = store.lookupCode(created.code.toLowerCase());
    assert.equal(found.planName, '个体老师版');
    assert.equal(found.hideWatermark, true);

    const used = store.consumeCredit({ rawCode: created.code, clientId: 'c1' });
    assert.equal(used.ok, true);
    assert.equal(used.remainingCredits, 99);

    const overview = store.listOverview();
    assert.equal(overview.summary.activeCodes, 1);
    assert.equal(overview.summary.totalUsed, 1);

    const topped = store.updateCode(created.code, { addCredits: 100 });
    assert.equal(topped.remainingCredits, 199);

    store.updateCode(created.code, { disabled: true });
    const blocked = store.consumeCredit({ rawCode: created.code, clientId: 'c1' });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.status, 403);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('blocks invalid activation codes and enforces free trial limit', () => {
  const { store, dir } = makeTempStore();
  try {
    const invalid = store.consumeCredit({ rawCode: 'QT-FAKE-0000', clientId: 'c1' });
    assert.equal(invalid.ok, false);
    assert.equal(invalid.status, 403);

    const first = store.consumeCredit({ rawCode: '', clientId: 'device-a', freeLimit: 2 });
    const second = store.consumeCredit({ rawCode: '', clientId: 'device-a', freeLimit: 2 });
    const third = store.consumeCredit({ rawCode: '', clientId: 'device-a', freeLimit: 2 });
    assert.equal(first.ok, true);
    assert.equal(first.remainingCredits, 1);
    assert.equal(second.ok, true);
    assert.equal(second.remainingCredits, 0);
    assert.equal(third.ok, false);
    assert.equal(third.status, 402);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('fresh stores contain no public demo code and legacy demo codes are rejected', () => {
  const { store, dir, file } = makeTempStore();
  try {
    assert.deepEqual(store.readData().codes, {});
    const code = 'QT-DEMO-2026';
    fs.writeFileSync(file, JSON.stringify({ codes: { [code]: { code, tier: 'trial', planName: '个体老师版',
      remainingCredits: 60, totalCredits: 60, usedCount: 0, hideWatermark: true } }, freeTrials: {} }));
    assert.equal(store.lookupCode(code), null);
    assert.equal(store.consumeCredit({ rawCode: code, clientId: 'test' }).status, 403);
    assert.equal(store.listOverview().codes.length, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
