import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import postcss from 'postcss';

const bundled = await build({ stdin: { contents: `
  export * from './src/data/storage';
  export * from './src/data/classBatch';
  export { ExportPreview } from './src/components/ExportPreview';
  export { BatchClassWorkspace } from './src/components/BatchClassWorkspace';
  export { AiWorkspace } from './src/components/AiWorkspace';
  export { analyzeMistakeAndGenerateReport } from './src/services/aiAnalyzer';
  export { createElement } from 'react';
  export { renderToStaticMarkup } from 'react-dom/server';
`, resolveDir: process.cwd() }, bundle: true, write: false, platform: 'node', format: 'cjs' });
const mod = { exports: {} };
new Function('require', 'module', 'exports', bundled.outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);
const { createWorkspace, createBatchSession, ExportPreview, BatchClassWorkspace, AiWorkspace,
  analyzeMistakeAndGenerateReport, createElement, renderToStaticMarkup } = mod.exports;
const render = (component, props) => renderToStaticMarkup(createElement(component, props));
const data = createWorkspace(), student = data.students[0], report = data.reportsByStudent[student.id][0];
const noop = () => {};

test('incomplete batch exports show a usable synchronization guide immediately below both disabled actions', () => {
  const props = { student, report, reports: [report], settings: data.settings, theme: 'emerald',
    onUpdateSettings: noop, onThemeChange: noop, onFocusBatchPublish: noop };
  const guide = '去生成并同步全班学情反馈 →';
  for (const [entries, totalStudents, incomplete] of [
    [[], 2, true], [[{ student, report }], 2, true], [[], 0, true], [[{ student, report }], 1, false],
  ]) {
    const html = render(ExportPreview, { ...props, batch: { name: '数学班', date: report.date, entries, totalStudents } });
    const buttons = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)];
    const zip = buttons.findIndex((button) => button[2] === '批量导出全班长图 (ZIP)');
    assert.ok(zip >= 0);
    assert.equal(buttons[zip + 1][2], '批量打印全班 A4 错题单');
    for (const button of buttons.slice(zip, zip + 2)) assert.equal(button[1].includes('disabled=""'), incomplete);
    assert.equal(html.includes(guide), incomplete);
    if (incomplete) {
      assert.equal(buttons[zip + 2][2], guide);
      assert.doesNotMatch(buttons[zip + 2][1], /disabled/);
    }
  }
  assert.ok(!render(ExportPreview, props).includes(guide));
});

test('batch publish has a focus target and image input remains available while advanced text is collapsed', () => {
  const group = { id: 'c1', name: '数学班', subject: '数学', grade: student.grade,
    teacherName: data.settings.teacherName, studentIds: [student.id] };
  const session = createBatchSession(group.id);
  session.sharedMistakes[0].mistakeImage = 'data:image/png;base64,fixture';
  const html = render(BatchClassWorkspace, { data: { ...data, classGroups: [group], selectedClassId: group.id,
    batchSessionsByClass: { [group.id]: session } }, onChange: noop, onOpenPricing: noop });
  assert.match(html, /<button id="batch-publish-sync-btn"[^>]*>生成并同步全班学情反馈<\/button>/);
  assert.match(html, /<details><summary>高级公式\/文字编辑<\/summary>/);
  assert.match(html, /<img src="data:image\/png;base64,fixture"/);
  assert.match(html, /<input[^>]*type="file"/);
});

test('single image-only input enables AI generation while an in-flight request stays disabled', () => {
  for (const isGenerating of [false, true]) {
    const html = render(AiWorkspace, { student, subject: report.subject, report, mistakeText: '',
      mistakeImage: 'data:image/png;base64,fixture', deductLesson: false, isGenerating });
    const button = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)]
      .find((match) => /一键生成错题解析与家长反馈|AI 教研解析中/.test(match[2]));
    assert.ok(button);
    assert.equal(button[1].includes('disabled=""'), isGenerating);
  }
});

test('explicit demo gives image-only mistakes usable guidance without claiming analysis or charging lessons', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ mode: 'demo' }) }));
  for (const mistakeText of ['', '   ']) {
    const generated = await analyzeMistakeAndGenerateReport({ student, subject: report.subject, mistakeText,
      mistakeImage: 'data:image/png;base64,fixture', performance: report.performance, deductLesson: 1, settings: data.settings });
    assert.equal(generated.originalQuestion, '');
    assert.equal(generated.mistakeImage, 'data:image/png;base64,fixture');
    assert.equal(generated.solutionSteps.length, 3);
    assert.ok(generated.solutionSteps.every((step) => step.trim()));
    assert.match(generated.solutionSteps[0], /原图/);
    assert.match(generated.errorCause, /未分析此自定义题目/);
    assert.equal(generated.isDraft, true);
    assert.equal(generated.generationMode, 'demo');
    assert.equal(generated.lessonDeducted, 0);
  }
});

const css = postcss.parse(readFileSync(new URL('../src/index.css', import.meta.url), 'utf8'));
function printDeclarations(selector) {
  const declarations = {};
  css.walkRules((rule) => {
    if (!rule.selectors.includes(selector)) return;
    let parent = rule.parent;
    while (parent && !(parent.type === 'atrule' && parent.name === 'media' && parent.params === 'print')) parent = parent.parent;
    if (parent) rule.walkDecls((decl) => { declarations[decl.prop] = decl.value; });
  });
  return declarations;
}

test('print CSS forces fresh student sheets with legacy and modern pagination, except after the last student', () => {
  for (const selector of ['.batch-print-root > .mistake-worksheet', '.pre-exam-print-root > .pre-exam-paper']) {
    const next = printDeclarations(selector), last = printDeclarations(`${selector}:last-child`);
    assert.equal(next['page-break-after'], 'always', selector);
    assert.equal(next['break-after'], 'page', selector);
    assert.equal(last['page-break-after'], 'auto', selector);
    assert.equal(last['break-after'], 'auto', selector);
  }
});

test('print CSS protects worksheet cut lines and individual exam answers from splitting', () => {
  for (const selector of ['.worksheet-solutions', '.pre-exam-answers > div']) {
    const declarations = printDeclarations(selector);
    assert.equal(declarations['page-break-inside'], 'avoid', selector);
    assert.equal(declarations['break-inside'], 'avoid', selector);
  }
  const heading = printDeclarations('.pre-exam-answers h2');
  assert.equal(heading['page-break-after'], 'avoid');
  assert.equal(heading['break-after'], 'avoid');
  assert.equal(printDeclarations('.pre-exam-answers')['border-top'], '1px dashed #475569');
});
