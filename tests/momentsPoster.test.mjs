import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const bundled = await build({
  stdin: { contents: `export * from './src/data/momentsPoster';
    export * from './src/data/storage'; export * from './src/data/monthlySummary';
    export * from './src/data/wechatQrCode'; export * from './src/services/workspaceSync';
    export { MomentsPoster } from './src/components/MomentsPosterModal';`, resolveDir: process.cwd() },
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const { buildMomentsPoster, buildMonthlySummary, createWorkspace, parseWorkspace, isWechatQrCode,
  createWorkspaceSync, MomentsPoster } = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`);
const qr = 'data:image/png;base64,iVBORw0KGgo=';
function fixture() {
  const workspace = createWorkspace();
  const student = workspace.students[0];
  const report = workspace.reportsByStudent[student.id][0];
  Object.assign(report, {
    originalQuestion: 'PRIVATE_WRONG_QUESTION', errorCause: 'PRIVATE_ERROR_CAUSE',
    mistakeImage: 'data:image/png;base64,PRIVATE_PHOTO', knowledgeTags: ['PRIVATE_WEAK_TAG'],
    solutionSteps: ['PRIVATE_SOLUTION'], nextStepPlan: 'PRIVATE_WARNING',
    teacherVoiceNote: 'PRIVATE_VOICE', lessonDeducted: 999,
    teacherComment: '今天非常专注，PRIVATE_ERROR_CAUSE 是薄弱点。PRIVATE_WRONG_QUESTION 扣分。家长电话 13812345678。',
    mastery_status: 'mastered', isDraft: false,
  });
  return { workspace, student, report };
}

test('daily public projection contains only positive highlights, never source diagnostics or mixed private comments', () => {
  const { student, report } = fixture();
  const before = structuredClone(report);
  const data = buildMomentsPoster(report, student);
  assert.deepEqual(Object.keys(data).sort(), ['kind', 'period', 'studentName', 'subject', 'highlights', 'teacherMessage'].sort());
  assert.equal(data.kind, 'daily');
  assert.equal(data.studentName, student.name);
  assert.equal(data.subject, report.subject);
  assert.equal(data.period, report.date);
  assert.equal(data.highlights.length, 2);
  assert.match(data.highlights[0], /知识掌握/);
  assert.match(data.teacherMessage, /专注/);
  assert.doesNotMatch(JSON.stringify(data), /PRIVATE_|13812345678|999|薄弱|扣分|errorCause|mistakeImage|originalQuestion/);
  assert.deepEqual(report, before);
});

test('monthly data never forwards recent mistakes, ranked weak tags, deductions or warnings from edited summary', () => {
  const { student, report } = fixture();
  const summary = buildMonthlySummary([report], student.name);
  summary.summaryText = '感谢耐心陪伴，PRIVATE_WRONG_QUESTION 有失分风险，PRIVATE_ERROR_CAUSE。';
  summary.renewalRecommendation = 'PRIVATE_RENEWAL';
  const before = structuredClone(summary);
  const data = buildMomentsPoster(summary, student);
  assert.equal(data.kind, 'monthly');
  assert.equal(data.period, summary.periodLabel);
  assert.match(data.highlights[0], /本月收获 1 次/);
  assert.match(data.teacherMessage, /陪伴/);
  assert.doesNotMatch(JSON.stringify(data), /PRIVATE_|失分|999|错题|扣分/);
  assert.deepEqual(summary, before);
});

test('missing mastery, low performance and empty monthly history produce no false attainment or low-score warnings', () => {
  const { student, report } = fixture();
  delete report.mastery_status;
  report.performance = { focus: 1, standard: 2, interaction: 3, homework: 1 };
  report.teacherComment = '';
  const daily = buildMomentsPoster(report, student);
  assert.deepEqual(daily.highlights, ['每一步学习积累，都值得被看见']);
  assert.doesNotMatch(JSON.stringify(daily), /表现出色|知识掌握|NaN|undefined/);
  const empty = buildMomentsPoster(buildMonthlySummary([], student.name), student);
  assert.equal(empty.highlights.length, 1);
  assert.doesNotMatch(JSON.stringify(empty), /表现出色|知识掌握|NaN|undefined/);
});

test('v1 archives round-trip unchanged with absent, empty or uploaded QR, including historical snapshots', () => {
  for (const value of [undefined, '', qr]) {
    const { workspace, report, student } = fixture();
    if (value !== undefined) workspace.settings.wechatQrCode = value;
    report.studentSnapshot = { ...student };
    report.studioSnapshot = { studioName: '旧工作室', teacherName: '旧老师', slogan: '旧标语', hideWatermark: true };
    const parsed = parseWorkspace(JSON.stringify(workspace));
    assert.equal(parsed.version, 1);
    assert.equal(parsed.settings.wechatQrCode, value);
    assert.deepEqual(parsed.settings, workspace.settings);
    assert.deepEqual(parsed.reportsByStudent, workspace.reportsByStudent);
    assert.deepEqual(parsed.students, workspace.students);
  }
});

test('malformed optional QR is ignored without breaking an otherwise valid archive', () => {
  for (const value of [null, 23, {}, 'https://tracker.test/qr.png', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,', 'data:image/png;base64,' + 'a'.repeat(1_000_000)]) {
    assert.equal(isWechatQrCode(value), false);
    const { workspace } = fixture();
    workspace.settings.wechatQrCode = value;
    assert.equal(parseWorkspace(JSON.stringify(workspace)).settings.wechatQrCode, undefined);
  }
});

test('poster omits QR box entirely when absent and renders embedded QR with white quiet zone in all themes', () => {
  const { workspace, report, student } = fixture();
  const data = buildMomentsPoster(report, student);
  for (const theme of ['emerald', 'navy', 'amber']) {
    const render = (wechatQrCode) => renderToStaticMarkup(React.createElement(MomentsPoster, {
      data, settings: { ...workspace.settings, wechatQrCode }, theme,
    }));
    for (const value of [undefined, '', 'https://tracker.test/image']) {
      assert.doesNotMatch(render(value), /data-moments-qr|<img|扫码与老师/);
    }
    const html = render(qr);
    assert.match(html, /data-moments-qr/);
    assert.match(html, /image-rendering:pixelated/);
    assert.match(html, /background-color:#FFFFFF;padding:10px/);
    assert.match(html, /width:420px;min-height:560px/);
    assert.doesNotMatch(html, /oklch|PRIVATE_|apiKey/);
  }
});

test('QR restores from cloud and upload/replacement/removal sync with brand settings while API key stays local', async (t) => {
  let local = createWorkspace();
  local.settings.apiKey = 'LOCAL_SECRET';
  const cloud = createWorkspace();
  cloud.settings.wechatQrCode = qr;
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    calls.push(options);
    return { ok: true, json: async () => ({ ok: true, workspace: cloud, updatedAt: '2026-12-11T00:00:00Z' }) };
  });
  const sync = createWorkspaceSync({ code: 'TEST', getWorkspace: () => local,
    restore: (next) => { local = next; }, onStatus: () => {}, debounceMs: 1 });
  t.after(() => sync.dispose());
  await sync.start();
  assert.equal(local.settings.wechatQrCode, qr);
  assert.equal(local.settings.apiKey, 'LOCAL_SECRET');
  for (const value of ['data:image/jpeg;base64,AAAA', '']) {
    local.settings.wechatQrCode = value;
    local.settings.teacherName = '新老师';
    await sync.syncNow();
    const uploaded = JSON.parse(calls.at(-1).body).workspace;
    assert.equal(uploaded.settings.wechatQrCode, value);
    assert.equal(uploaded.settings.teacherName, '新老师');
    assert.doesNotMatch(calls.at(-1).body, /LOCAL_SECRET/);
    assert.equal(parseWorkspace(JSON.stringify(uploaded)).settings.wechatQrCode, value);
  }
});
