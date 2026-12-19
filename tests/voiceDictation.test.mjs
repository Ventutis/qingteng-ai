import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const bundled = await build({ entryPoints: ['src/utils/voiceDictation.ts'], bundle: true,
  write: false, platform: 'node', format: 'esm' });
const { getSpeechRecognition, startVoiceDictation } = await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
);

function setup(t, initialText = '') {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let recognition;
  class Recognition {
    constructor() { recognition = this; }
    start() { this.started = true; }
    stop() { this.stopped = (this.stopped ?? 0) + 1; }
    abort() { this.aborted = true; }
  }
  const texts = [], errors = [], states = [];
  const session = startVoiceDictation(Recognition, { initialText,
    onText: (text) => texts.push(text), onError: (error) => errors.push(error),
    onStopping: () => states.push('stopping'), onEnd: () => states.push('ended') });
  t.after(() => session.cancel());
  return { recognition, session, texts, errors, states };
}

test('unsupported environments and vendor-prefixed Web Speech detection are safe', (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  t.after(() => previous ? Object.defineProperty(globalThis, 'window', previous) : delete globalThis.window);
  delete globalThis.window;
  assert.equal(getSpeechRecognition(), undefined);
  globalThis.window = {};
  assert.equal(getSpeechRecognition(), undefined);
  const standard = class {}, prefixed = class {};
  globalThis.window = { webkitSpeechRecognition: prefixed };
  assert.equal(getSpeechRecognition(), prefixed);
  globalThis.window.SpeechRecognition = standard;
  assert.equal(getSpeechRecognition(), standard);
});

test('Chinese continuous dictation replaces interim results and keeps earlier teacher observations', (t) => {
  const { recognition, texts } = setup(t, '已有观察');
  assert.equal(recognition.lang, 'zh-CN');
  assert.equal(recognition.continuous, true);
  assert.equal(recognition.interimResults, true);
  assert.equal(recognition.started, true);
  recognition.onresult({ results: [[{ transcript: '今天' }]] });
  recognition.onresult({ results: [[{ transcript: '今天主动检查。' }], [{ transcript: '还讲清了思路。' }]] });
  assert.deepEqual(texts, ['已有观察\n今天', '已有观察\n今天主动检查。还讲清了思路。']);
});

test('30-second deadline stops recording once and accepts final results before ending', (t) => {
  const { recognition, texts, states } = setup(t);
  t.mock.timers.tick(29_999);
  assert.equal(recognition.stopped, undefined);
  t.mock.timers.tick(1);
  assert.equal(recognition.stopped, 1);
  assert.deepEqual(states, ['stopping']);
  recognition.onresult({ results: [[{ transcript: '最后一句。' }]] });
  recognition.onend();
  assert.deepEqual(texts, ['最后一句。']);
  assert.deepEqual(states, ['stopping', 'ended']);
  t.mock.timers.tick(31_000);
  assert.equal(recognition.stopped, 1);
  assert.equal(recognition.onresult, null);
});

test('manual stop has a bounded finalization window even if the browser never emits end', (t) => {
  const { recognition, session, states } = setup(t);
  session.stop();
  session.stop();
  assert.equal(recognition.stopped, 1);
  t.mock.timers.tick(1000);
  assert.equal(recognition.aborted, true);
  assert.deepEqual(states, ['stopping', 'ended']);
});

test('report switching, unmounting or manual editing cancels callbacks and the timeout', (t) => {
  const { recognition, session, texts, states } = setup(t);
  const delayedResult = recognition.onresult;
  session.cancel();
  delayedResult({ results: [[{ transcript: '不能写进另一个报告' }]] });
  t.mock.timers.tick(31_000);
  assert.deepEqual(texts, []);
  assert.deepEqual(states, []);
  assert.equal(recognition.stopped, undefined);
  assert.equal(recognition.aborted, true);
});

test('permission denial ends cleanly with a friendly editable fallback', (t) => {
  const { recognition, errors, states } = setup(t);
  recognition.onerror({ error: 'not-allowed' });
  assert.match(errors[0], /麦克风权限未开启.*直接输入/);
  assert.deepEqual(states, ['ended']);
  assert.equal(recognition.onresult, null);
});

test('a synchronous start failure clears its timer and recognition callbacks', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let recognition, ended = 0;
  class Recognition {
    constructor() { recognition = this; }
    start() { throw new Error('denied'); }
    abort() { this.aborted = true; }
    stop() { assert.fail('failed startup must not keep a deadline'); }
  }
  assert.throws(() => startVoiceDictation(Recognition, { initialText: '', onText() {}, onError() {},
    onStopping() {}, onEnd() { ended++; } }), /denied/);
  assert.equal(recognition.aborted, true);
  assert.equal(ended, 1);
  t.mock.timers.tick(31_000);
});
