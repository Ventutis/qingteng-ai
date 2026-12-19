import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const bundled = await build({ entryPoints: ['src/data/englishStudio.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { parseCustomWordList, VOCABULARY_PACKS, ESSAY_PRESETS, evaluateEssayLocal, DIMENSION_LIMITS,
  DICTATION_MODES, createDictationItems, paginateDictation } = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`);
const student = Object.freeze({ name: '林晓' });

test('custom word lists accept both formats, CRLF, phrases, numbering and hyphenated words', () => {
  assert.deepEqual(parseCustomWordList("1. environment - 环境\r\n protect 保护\nlook after - 照顾\n2、take care of 照顾；照料\nwell-known - 著名的\ncan't 不能\nconfident — 自信的\n"), [
    { word: 'environment', meaning: '环境' }, { word: 'protect', meaning: '保护' },
    { word: 'look after', meaning: '照顾' }, { word: 'take care of', meaning: '照顾；照料' },
    { word: 'well-known', meaning: '著名的' }, { word: "can't", meaning: '不能' }, { word: 'confident', meaning: '自信的' },
  ]);
});
test('parser ignores malformed rows and deduplicates without losing the first definition', () => {
  assert.deepEqual(parseCustomWordList(' \nwrong\n中文 - meaning\n- 缺单词\nword -\nword - -\n123 - 数字\napple - 苹果\nAPPLE 苹果树\npear 梨'), [
    { word: 'apple', meaning: '苹果' }, { word: 'pear', meaning: '梨' },
  ]);
  assert.deepEqual(parseCustomWordList(''), []);
});
test('both named vocabulary packs contain twenty unique English words with Chinese definitions', () => {
  assert.deepEqual(VOCABULARY_PACKS.map((pack) => pack.name), ['中考高频核心20词', '高考读后续写情绪动作20词']);
  assert.equal(new Set(VOCABULARY_PACKS.map((pack) => pack.id)).size, 2);
  for (const pack of VOCABULARY_PACKS) {
    assert.equal(pack.words.length, 20);
    assert.equal(new Set(pack.words.map((item) => item.word.toLowerCase())).size, 20);
    for (const item of pack.words) { assert.match(item.word, /^[a-z]+$/); assert.match(item.meaning, /[\u4e00-\u9fff]/); }
  }
});
test('presets cover environmental, school-life and advice-letter writing and generate deterministic grounded reports', () => {
  assert.deepEqual(ESSAY_PRESETS.map((preset) => preset.id), ['environment', 'school-life', 'advice-letter']);
  for (const preset of ESSAY_PRESETS) {
    assert.ok(preset.essayText.split(/\s+/).length >= 80);
    const result = evaluateEssayLocal(student, preset.level, preset.topic, preset.essayText);
    assert.deepEqual(result, evaluateEssayLocal(student, preset.level, preset.topic, preset.essayText));
    assert.equal(result.maxScore, preset.level === '中考' ? 15 : 25);
    assert.equal(result.totalScore, Object.values(result.dimensionScores).reduce((a, b) => a + b, 0));
    for (const [dimension, score] of Object.entries(result.dimensionScores)) {
      assert.ok(Number.isInteger(score) && score >= 0 && score <= DIMENSION_LIMITS[preset.level][dimension]);
    }
    assert.ok(result.totalScore > 0 && result.totalScore <= result.maxScore);
    assert.ok(result.corrections.length >= 2);
    for (const correction of result.corrections) {
      assert.ok(preset.essayText.includes(correction.original));
      assert.notEqual(correction.corrected, correction.original);
      assert.ok(correction.reason.length > 0);
    }
    assert.ok(result.upgrades.length > 0);
    for (const upgrade of result.upgrades) { assert.ok(preset.essayText.includes(upgrade.basic)); assert.ok(upgrade.advanced && upgrade.note); }
    assert.ok(result.polishedEssay.length > 0);
    assert.ok(result.parentComment.includes(student.name) && result.parentComment.includes(preset.topic));
    assert.match(result.parentComment, /本地演示参考分.*老师复核/);
  }
});
test('corrections handle multiple rules in a sentence, preserve paragraph structure and leave unrelated writing alone', () => {
  const essay = 'I enjoy read books and I am agree with you.\nWe watched a film yesterday.';
  const report = evaluateEssayLocal(student, '中考', 'Reading', essay);
  assert.equal(report.corrections.length, 1);
  assert.equal(report.corrections[0].corrected, 'I enjoy reading books and I agree with you.');
  assert.equal(report.polishedEssay, 'I enjoy reading books and I agree with you.\nWe watched a film yesterday.');
  const unchanged = 'The astronomer observed Saturn through a telescope.';
  const other = evaluateEssayLocal(student, '高考', 'Space', unchanged);
  assert.deepEqual(other.corrections, []);
  assert.deepEqual(other.upgrades, []);
  assert.equal(other.polishedEssay, unchanged);
});
test('empty and non-English inputs receive zero; short, repetitive and long essays stay within score bounds', () => {
  for (const level of ['中考', '高考']) {
    for (const input of ['', '   \n', '只有中文。123!?']) {
      const report = evaluateEssayLocal(student, level, '', input);
      assert.equal(report.totalScore, 0);
      assert.deepEqual(report.dimensionScores, { content: 0, grammar: 0, expression: 0 });
      assert.equal(report.polishedEssay, '');
      assert.deepEqual(report.corrections, []);
      assert.deepEqual(report.upgrades, []);
    }
    const short = evaluateEssayLocal(student, level, '', 'Hello.');
    const full = evaluateEssayLocal(student, level, '', ESSAY_PRESETS[0].essayText);
    assert.ok(short.totalScore < full.totalScore);
    for (const text of ['I am agree. '.repeat(100), 'A well written sentence. '.repeat(1000)]) {
      const report = evaluateEssayLocal(student, level, '', text);
      assert.ok(report.totalScore >= 0 && report.totalScore <= report.maxScore);
      assert.ok(Object.values(report.dimensionScores).every((score) => score >= 0));
    }
  }
});
test('expression upgrades preserve attributive adjectives and think-about phrases, and handle that clauses', () => {
  const original = 'I think about a very important problem.';
  assert.equal(evaluateEssayLocal(student, '中考', '', original).polishedEssay, original);
  assert.equal(evaluateEssayLocal(student, '中考', '', 'I think that it is very important to read.').polishedEssay,
    'In my opinion, it is of great importance to read.');
});
test('dictation modes expose only the requested prompt and keep answers, numbering and source words intact', () => {
  assert.deepEqual(DICTATION_MODES, ['看中文写英文', '看英文写中文', '中英混合']);
  const words = Object.freeze(VOCABULARY_PACKS[0].words.map((word) => Object.freeze({ ...word })));
  for (const mode of DICTATION_MODES) {
    const items = createDictationItems(words, mode);
    items.forEach((item, index) => {
      const writeEnglish = mode === '看中文写英文' || (mode === '中英混合' && index % 2 === 0);
      assert.equal(item.number, index + 1);
      assert.equal(item.writeEnglish, writeEnglish);
      assert.equal(item.prompt, writeEnglish ? words[index].meaning : words[index].word);
      assert.equal(item.answer, writeEnglish ? words[index].word : words[index].meaning);
    });
    assert.deepEqual(items, createDictationItems(words, mode));
  }
});
test('pagination preserves every item and its matching answer across packs and custom lists', () => {
  assert.deepEqual(paginateDictation([]), []);
  const words = Array.from({ length: 43 }, (_, index) => ({ word: `word${index}`, meaning: `释义${index}` }));
  const items = createDictationItems(words, '中英混合');
  const pages = paginateDictation(items);
  assert.deepEqual(pages.map((page) => page.length), [20, 20, 3]);
  assert.deepEqual(pages.flat(), items);
  const longItems = createDictationItems(Array.from({ length: 20 }, () => ({ word: 'environment', meaning: '这是比较长的中文释义，需要额外的书写和答案空间。'.repeat(3) })), '中英混合');
  const longPages = paginateDictation(longItems);
  assert.ok(longPages.length > 1);
  assert.deepEqual(longPages.flat(), longItems);
});
test('workspace integration preserves original modes and adds an isolated English branch with student identity', async () => {
  const app = await readFile('src/App.tsx', 'utf8');
  for (const [id, label] of [['mistakes', '课后错题提分'], ['study', '晚托伴学核销'], ['english', '英语词文精批']]) {
    assert.ok(app.includes(`id: '${id}', label: '${label}'`));
  }
  assert.match(app, /mode === 'mistakes' && <FeedbackHistory/);
  assert.match(app, /<StudyRoomPanel/);
  assert.match(app, /<AiWorkspace/);
  assert.match(app, /<ExportPreview/);
  assert.match(app, /<EnglishStudioPanel\s+key=\{selectedStudent.id\}\s+student=\{selectedStudent\}/);
});
