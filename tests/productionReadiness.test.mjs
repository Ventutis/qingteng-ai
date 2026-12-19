import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const bundled = await build({
  stdin: { contents: `
    export { createElement } from 'react';
    export { renderToStaticMarkup } from 'react-dom/server';
    export { App } from './src/App';
    export * from './src/data/presets';
    export * from './src/data/storage';
    export * from './src/data/backup';
    export * from './src/data/monthlySummary';
    export { MonthlyProgressReport, formatMonthlyWechatText } from './src/components/MonthlyProgressReport';
    export { FeedbackHistory } from './src/components/FeedbackHistory';
    export { LegalPage } from './src/components/LegalPage';
    export { SupportContact } from './src/components/SupportContact';
    export { fetchServiceHealth } from './src/services/health';
    export { PricingModal } from './src/components/PricingModal';
    export { StudentSidebar } from './src/components/StudentSidebar';
    export { AiWorkspace } from './src/components/AiWorkspace';
    export { StorageBackupModal } from './src/components/StorageBackupModal';
    export { analyzeMistakeAndGenerateReport } from './src/services/aiAnalyzer';
  `, resolveDir: process.cwd() }, bundle: true, write: false, platform: 'node', format: 'cjs',
});
const module = { exports: {} };
new Function('require', 'module', 'exports', bundled.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
const { createElement, renderToStaticMarkup, App, DEMO_PRESETS, createInitialReport, switchReportSubject,
  getSubjectPreset, createWorkspace, parseWorkspace, LegalPage, SupportContact, fetchServiceHealth, serializeBackup, restoreBackup, buildMonthlySummary,
  MonthlyProgressReport, formatMonthlyWechatText, FeedbackHistory, PricingModal, StudentSidebar,
  AiWorkspace, StorageBackupModal, analyzeMistakeAndGenerateReport } = module.exports;
const render = (Component, props) => renderToStaticMarkup(createElement(Component, props));
const data = createWorkspace(), student = data.students[0];
const noop = () => {};

test('all five subjects initialize authentic, independent matching drafts', () => {
  const expected = { 数学: /二次函数/, 英语: /research team/, 物理: /浮力/, 化学: /氢气/, 语文: /修辞/ };
  assert.equal(Object.keys(DEMO_PRESETS).length, 5);
  for (const [subject, question] of Object.entries(expected)) {
    const report = createInitialReport({ ...student, subject });
    assert.equal(report.subject, subject);
    assert.match(report.originalQuestion, question);
    assert.equal(report.isDraft, true);
    assert.ok(report.errorCause && report.teacherComment && report.solutionSteps.length && report.variants.length);
    assert.notEqual(report.solutionSteps, getSubjectPreset(subject).solutionSteps);
    assert.notEqual(report.variants[0], getSubjectPreset(subject).variants[0]);
  }
});

test('every subject-to-subject sample switch replaces the full analysis without mutating history', () => {
  for (const source of Object.values(DEMO_PRESETS)) {
    for (const target of Object.values(DEMO_PRESETS)) {
      const saved = { ...createInitialReport({ ...student, subject: source.subject }), isDraft: false,
        lessonDeducted: 1, mastery_status: 'mastered', studentSnapshot: student };
      const before = structuredClone(saved);
      const result = switchReportSubject(saved, target.subject, saved.originalQuestion);
      for (const key of ['subject', 'originalQuestion', 'errorCause', 'knowledgeTags', 'solutionSteps', 'variants', 'teacherComment', 'nextStepPlan']) {
        assert.deepEqual(result[key], target[key], `${source.subject} -> ${target.subject}: ${key}`);
      }
      assert.equal(result.isDraft, true);
      assert.equal(result.lessonDeducted, 0);
      assert.equal(result.studentSnapshot, undefined);
      assert.equal(result.mastery_status, undefined);
      assert.deepEqual(saved, before);
    }
  }
});

test('custom text and image inputs survive switching while obsolete analysis is cleared', () => {
  for (const isDraft of [true, false]) {
    const report = { ...createInitialReport(student), isDraft };
    const result = switchReportSubject(report, '化学', '老师自己输入的反应实验题');
    assert.equal(result.subject, '化学');
    assert.equal(result.originalQuestion, '老师自己输入的反应实验题');
    assert.equal(result.errorCause, '');
    assert.equal(result.teacherComment, '');
    assert.deepEqual(result.solutionSteps, []);
    assert.deepEqual(result.knowledgeTags, []);
    assert.deepEqual(result.variants, []);
    const image = switchReportSubject(report, '物理', '', 'data:image/png;base64,fixture');
    assert.equal(image.mistakeImage, 'data:image/png;base64,fixture');
    assert.deepEqual(image.solutionSteps, []);
  }
});

test('privacy and terms render at their routes without needing workspace storage', () => {
  const previous = globalThis.window;
  try {
    for (const [pathname, title] of [['/privacy', '隐私保护政策'], ['/terms', '用户服务协议、退款、发票与数据导出说明']]) {
      globalThis.window = { location: { pathname } };
      const html = render(App);
      assert.match(html, new RegExp(title));
      assert.match(html, /href="\/app"/);
      assert.doesNotMatch(html, /AI错题工作台/);
      assert.match(html, /JSON/);
    }
  } finally { globalThis.window = previous; }
});

test('/app renders workspace, footer, storage entry and truthful free quota', () => {
  const previous = globalThis.window;
  try {
    globalThis.window = { location: { pathname: '/app', search: '' } };
    const html = render(App);
    assert.match(html, /AI错题工作台/);
    assert.match(html, /href="\/privacy"/);
    assert.match(html, /href="\/terms"/);
    assert.match(html, /数据存储与备份管理/);
    assert.match(html, /免费体验（余 10 次）/);
  } finally { globalThis.window = previous; }
});

test('history and monthly count only saved reports, and monthly headers cover all saved subjects', () => {
  const draft = createInitialReport(student);
  const saved = [{ ...draft, id: 'english', isDraft: false, subject: '英语' },
    { ...draft, id: 'physics', isDraft: false, subject: '物理' }];
  for (const reports of [[draft], [draft, ...saved]]) {
    const summary = buildMonthlySummary(reports);
    const history = render(FeedbackHistory, { student, reports, selectedReportId: draft.id, onSelect: noop, onNew: noop });
    assert.match(history, new RegExp(`反馈历史 · ${summary.sessionCount} 份`));
    const monthly = render(MonthlyProgressReport, { student, settings: data.settings, summary, summaryText: summary.summaryText, palette: {} });
    if (!summary.sessionCount) assert.match(monthly, /当前为演示预览（尚无已保存课后记录）/);
    else assert.match(monthly, /多学科综合/);
  }
});

test('monthly clipboard and history snippets preserve readable formulas', () => {
  const report = { ...createInitialReport({ ...student, subject: '物理' }), isDraft: false };
  const summary = buildMonthlySummary([report]);
  const text = formatMonthlyWechatText(student, data.settings, summary, '$x^2$ 与 $\\frac{a}{b}$');
  assert.match(text, /x² 与 \(a\)\/\(b\)/);
  assert.match(text, /ρ水/);
  assert.match(text, /初三 · 物理/);
  assert.doesNotMatch(text, /[$\\]/);
  const history = render(FeedbackHistory, { student, reports: [report], selectedReportId: report.id });
  assert.doesNotMatch(history, /\\mathrm|\\times|\$|\\text/);
});

test('pricing has purchase actions and policies without public codes or simulated upgrades', () => {
  const html = render(PricingModal, { settings: data.settings, onUpdateSettings: noop, onRedeemed: noop, onClose: noop });
  for (const label of ['选择首月体验卡 ¥19.9', '选择个人小班年费版 ¥599', '选择小型机构工作室版 ¥1999', '退款规则', '电子普通发票', 'JSON/长图/PDF']) assert.ok(html.includes(label), label);
  assert.doesNotMatch(html, /QT-DEMO|模拟开通|模拟切换|测试可用/);
});

test('student limits and rating labels are honest for each plan', () => {
  for (const [planName, limit] of [['免费体验版', 3], ['个体老师版', 50], ['工作室版', 200]]) {
    const html = render(StudentSidebar, { students: [student], selectedStudentId: student.id, settings: { ...data.settings, planName } });
    assert.ok(html.includes(`1/${planName === '工作室版' ? '100+' : limit}`));
    if (planName !== '免费体验版') assert.doesNotMatch(html, /剩余 AI 额度|剩 10 次/);
  }
  const report = createInitialReport(student);
  const html = render(AiWorkspace, { student, subject: '数学', report, mistakeText: report.originalQuestion,
    aiModeLabel: '当前为本地样例演示（未连接实时大模型）' });
  assert.match(html, /当前为本地样例演示（未连接实时大模型）/);
  assert.match(html, /5分·突出/);
  assert.match(html, /4分·良好/);
});

test('backup is portable teaching data, validates imports, and cannot grant paid rights', () => {
  const workspace = createWorkspace();
  workspace.settings = { ...workspace.settings, apiKey: 'secret-key', activationCode: 'secret-code', planName: '工作室版', hideWatermark: true };
  const raw = serializeBackup(workspace);
  assert.doesNotMatch(raw, /secret-key|secret-code/);
  const restored = restoreBackup(raw, data.settings);
  assert.deepEqual(restored.students, workspace.students);
  assert.deepEqual(restored.reportsByStudent, workspace.reportsByStudent);
  assert.equal(restored.settings.planName, '免费体验版');
  assert.equal(restored.settings.hideWatermark, false);
  assert.throws(() => restoreBackup('{"version":99}', data.settings));
  assert.throws(() => restoreBackup('bad JSON', data.settings));
  const html = render(StorageBackupModal, { data, status: { state: 'local' }, storageError: null, onClose: noop });
  assert.match(html, /数据存储与备份管理/);
  assert.match(html, /导出本地 JSON 备份/);
  assert.match(html, /导入恢复备份/);
  assert.doesNotMatch(html, /选择首月体验卡/);
});

test('analysis failures never silently produce local samples; explicit demo stays draft', async (t) => {
  const report = createInitialReport(student);
  const input = { student, subject: '数学', mistakeText: report.originalQuestion,
    performance: report.performance, deductLesson: 1, settings: data.settings };
  // getClientId needs a stable localStorage shim in this isolated test.
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  await assert.rejects(analyzeMistakeAndGenerateReport({ ...input, settings: { ...data.settings, apiKey: 'test' } }));
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ mode: 'demo' }) }));
  const previous = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => 'test-client', setItem: noop };
  try {
    const imageExample = await analyzeMistakeAndGenerateReport({ ...input, mistakeImage: 'data:image/png;base64,fixture' });
    assert.deepEqual(imageExample.solutionSteps, []);
    assert.match(imageExample.errorCause, /未分析此自定义题目/);
    const example = await analyzeMistakeAndGenerateReport(input);
    assert.equal(example.isDraft, true);
    assert.equal(example.generationMode, 'demo');
    assert.equal(example.lessonDeducted, 0);
    for (const subject of ['化学', '语文']) {
      const result = await analyzeMistakeAndGenerateReport({ ...input, subject, mistakeText: getSubjectPreset(subject).originalQuestion });
      assert.equal(result.subject, subject);
      assert.equal(result.originalQuestion, getSubjectPreset(subject).originalQuestion);
    }
  } finally { globalThis.localStorage = previous; }
});

test('only exact untouched examples or empty input can auto-switch to another example', () => {
  const report = createInitialReport(student);
  for (const source of Object.values(DEMO_PRESETS)) {
    for (const question of ['', source.originalQuestion]) {
      const result = switchReportSubject(report, '英语', question);
      assert.equal(result.originalQuestion, DEMO_PRESETS.english.originalQuestion);
      assert.equal(result.subjectInputPreserved, undefined);
    }
    for (const question of [' ', ` ${source.originalQuestion}`, `${source.originalQuestion}\n`, '自定义题干']) {
      const result = switchReportSubject(report, '英语', question);
      assert.equal(result.originalQuestion, question);
      assert.equal(result.subjectInputPreserved, true);
    }
    const image = 'data:image/png;base64,custom';
    const preserved = switchReportSubject(report, '英语', source.originalQuestion, image);
    const workspace = createWorkspace();
    workspace.reportsByStudent[student.id] = [preserved];
    const reloaded = parseWorkspace(JSON.stringify(workspace)).reportsByStudent[student.id][0];
    assert.equal(reloaded.originalQuestion, source.originalQuestion);
    assert.equal(reloaded.mistakeImage, image);
  }
});

test('legacy mismatched drafts self-heal to report subject while preserving selections and saved history', () => {
  for (const source of Object.values(DEMO_PRESETS)) {
    for (const target of Object.values(DEMO_PRESETS)) {
      if (source.subject === target.subject) continue;
      const workspace = createWorkspace();
      const dirty = { ...createInitialReport({ ...student, subject: source.subject }), subject: target.subject };
      const saved = { ...dirty, id: 'saved', isDraft: false };
      const custom = { ...dirty, id: 'custom', originalQuestion: '老师自己的题目', mistakeImage: 'data:image/png;base64,test' };
      workspace.reportsByStudent[student.id] = [saved, dirty, custom];
      workspace.selectedReportIds[student.id] = dirty.id;
      const restored = parseWorkspace(JSON.stringify(workspace));
      const [savedAfter, fixed, customAfter] = restored.reportsByStudent[student.id];
      for (const key of ['subject', 'originalQuestion', 'errorCause', 'knowledgeTags', 'solutionSteps', 'variants', 'teacherComment', 'nextStepPlan']) {
        assert.deepEqual(fixed[key], target[key], key);
      }
      assert.equal(fixed.isDraft, true);
      assert.equal(fixed.lessonDeducted, 0);
      assert.equal(restored.selectedReportIds[student.id], fixed.id);
      assert.deepEqual(savedAfter, saved);
      assert.deepEqual(customAfter, custom);
      assert.deepEqual(restored.students, workspace.students);
      assert.deepEqual(restored.settings, workspace.settings);
      assert.deepEqual(parseWorkspace(JSON.stringify(restored)), restored);
    }
  }
});

test('new teachers start at 1/3 with a labeled demo and two available student slots', () => {
  const workspace = createWorkspace();
  assert.equal(workspace.students.length, 1);
  assert.equal(workspace.students[0].name, '林子轩');
  assert.equal(workspace.students[0].grade, '初三');
  assert.equal(workspace.students[0].subject, '数学');
  const html = render(StudentSidebar, { students: workspace.students, selectedStudentId: student.id, settings: workspace.settings });
  assert.match(html, /示例学生/);
  assert.match(html, /1\/3/);
});

test('workspace exposes a live formula strip and optional example action without duplicate sample row', () => {
  const report = createInitialReport(student);
  const props = { student, subject: '英语', report,
    subjectNotice: '已切换学科为【英语】，保留您已录入的题干（如需替换为该科示例题，可点右侧载入示例）' };
  const html = render(AiWorkspace, { ...props, mistakeText: '自定义 $x^2 + 123$' });
  assert.match(html, /公式排版预览/);
  assert.match(html, /katex/);
  assert.match(html, /已切换学科为【英语】，保留您已录入的题干/);
  assert.match(html, /载入该科示例/);
  assert.doesNotMatch(html, /快速体验样题/);
  assert.doesNotMatch(render(AiWorkspace, { ...props, mistakeText: '没有公式' }), /公式排版预览/);
});

test('configured contacts appear directly in pricing, both legal pages and compact footer', () => {
  const health = { llmConfigured: false, supportWechatId: 'official-support', supportEmail: 'help@example.com',
    supportQrUrl: 'https://example.com/support.png', icpBeian: '苏ICP备测试号' };
  for (const config of [health, { ...health, supportWechatId: '', supportQrUrl: '' }]) {
    const pages = [render(PricingModal, { settings: data.settings, health: config }),
      ...['privacy', 'terms'].map((kind) => render(LegalPage, { kind, health: config })),
      render(SupportContact, { health: config, compact: true })];
    for (const html of pages) {
      assert.match(html, /href="mailto:help@example.com"/);
      assert.match(html, /苏ICP备测试号/);
      assert.match(html, /href="https:\/\/beian.miit.gov.cn\/"/);
      assert.doesNotMatch(html, /联系方式暂未|联系方式未配置|官网.*获取开通指引/);
      if (config.supportWechatId) assert.match(html, /official-support/);
      if (config.supportQrUrl) assert.match(html, /https:\/\/example.com\/support.png/);
    }
  }
});

test('health client carries all public contact fields and defaults absent fields to empty strings', async (t) => {
  for (const payload of [{ llmConfigured: true }, { llmConfigured: false, supportWechatId: 'support',
    supportEmail: 'help@example.com', supportQrUrl: 'https://example.com/qr.png', icpBeian: '苏ICP备测试号' }]) {
    t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => payload }));
    const health = await fetchServiceHealth();
    for (const key of ['supportWechatId', 'supportEmail', 'supportQrUrl', 'icpBeian']) {
      assert.equal(health[key], payload[key] ?? '');
    }
  }
});
