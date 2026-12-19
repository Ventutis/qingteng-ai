import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const bundled = await build({
  stdin: { contents: `
    export { createElement } from 'react';
    export { renderToStaticMarkup } from 'react-dom/server';
    export { ExportPreview } from './src/components/ExportPreview';
    export { MonthlyProgressReport } from './src/components/MonthlyProgressReport';
    export { StudyRoomPanel } from './src/components/StudyRoomPanel';
    export { StudentSidebar } from './src/components/StudentSidebar';
    export { AiWorkspace } from './src/components/AiWorkspace';
    export { FeedbackHistory } from './src/components/FeedbackHistory';
    export { createWorkspace } from './src/data/storage';
    export { buildMonthlySummary } from './src/data/monthlySummary';
  `, resolveDir: process.cwd() },
  bundle: true, write: false, platform: 'node', format: 'cjs',
});
const module = { exports: {} };
new Function('require', 'module', 'exports', bundled.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
const { createElement, renderToStaticMarkup, ExportPreview, MonthlyProgressReport, StudyRoomPanel,
  StudentSidebar, AiWorkspace, FeedbackHistory, createWorkspace, buildMonthlySummary } = module.exports;
const render = (component, props) => renderToStaticMarkup(createElement(component, props));
const noop = () => {};
const data = createWorkspace();
const student = { ...data.students[0], remainingLessons: 2 };
const report = { ...data.reportsByStudent[student.id][0], lessonDeducted: 1,
  studentSnapshot: { ...student, remainingLessons: 3 },
  studioSnapshot: { studioName: '历史品牌', teacherName: '历史老师', slogan: '历史标语', hideWatermark: true },
};

test('single historical card uses live visibility while retaining historical branding and balance', () => {
  for (const enabled of [false, true]) {
    const html = render(ExportPreview, { student, report: { ...report,
      studioSnapshot: { ...report.studioSnapshot, showLessonBalanceInReports: !enabled } },
      reports: [report], settings: { ...data.settings, showLessonBalanceInReports: enabled },
      theme: 'emerald', onThemeChange: noop, onUpdateSettings: noop });
    assert.match(html, /历史品牌/);
    assert.match(html, new RegExp(`role="switch" aria-checked="${enabled}"`));
    // The toolbar label is teacher-facing; inspect the exported card content separately.
    const card = html.slice(html.indexOf('课后专属学情反馈单'));
    if (enabled) {
      assert.match(card, /剩余课时/);
      assert.match(card, /本次消课 1 节/);
      assert.match(card, /提前沟通续课安排/);
      assert.match(card, /<strong>3 节<\/strong>/);
    } else assert.doesNotMatch(card, /剩余|本次消课|续课/);
  }
});

test('monthly and study room PNG cards hide balances and renewal wording until enabled', () => {
  for (const enabled of [undefined, false, true]) {
    for (const remainingLessons of [0, 3, 4]) {
      const settings = { ...data.settings, showLessonBalanceInReports: enabled };
      const currentStudent = { ...student, remainingLessons };
      const monthly = render(MonthlyProgressReport, { student: currentStudent, settings,
        summary: buildMonthlySummary([report], student.name), summaryText: '学习进步', palette: {} });
      const study = render(StudyRoomPanel, { student: currentStudent, settings, logs: [], date: '2026-12-11',
        theme: 'emerald', onDateChange: noop, onThemeChange: noop, onUpdateLog: noop, onUpdateSettings: noop });
      const studyCard = study.slice(study.indexOf('data-study-report'), study.indexOf('study-export-actions'));
      for (const card of [monthly, studyCard]) {
        if (enabled) {
          assert.match(card, /剩余/);
          if (remainingLessons <= 3) assert.match(card, /续课温馨提醒/);
          else assert.doesNotMatch(card, /续课温馨提醒/);
        } else assert.doesNotMatch(card, /剩余|续课|续费/);
      }
    }
  }
});

test('teacher sidebar keeps balances and low-lesson warnings visible with visibility off', () => {
  const html = render(StudentSidebar, { students: [student], selectedStudentId: student.id,
    settings: { ...data.settings, showLessonBalanceInReports: false },
    onSelectStudent: noop, onAddStudent: noop, onAdjustLesson: noop, onOpenPricing: noop });
  assert.match(html, /仅剩 2 课时/);
  assert.match(html, /续费/);
});

test('mastery progress is absent at zero and renders before the chart with export-safe colors in every theme', () => {
  for (const accentText of ['#0F5132', '#1E3A5F', '#92400E']) {
    const palette = { accentText, cardBg: '#FFFFFF', border: '#E2E8F0', headerBg: accentText,
      headerAccent: '#FFFFFF', softBg: '#F8FAFC' };
    for (const masteredCount of [0, 1, 3]) {
      const reports = Array.from({ length: 3 }, (_, i) => ({ ...report, id: String(i), isDraft: false,
        mastery_status: i < masteredCount ? 'mastered' : undefined }));
      const summary = buildMonthlySummary(reports);
      const html = render(MonthlyProgressReport, { student, settings: data.settings, summary, summaryText: '', palette });
      if (masteredCount === 0) {
        assert.doesNotMatch(html, /data-mastery-progress|错题消灭进度条|掌握率|role="progressbar"/);
      } else {
        const progress = html.slice(html.indexOf('data-mastery-progress'), html.indexOf('01 / 课堂表现四维评估'));
        assert.match(progress, /错题消灭进度条/);
        assert.ok(progress.includes(`已彻底消灭 ${masteredCount} / 3 道高频错题（掌握率 ${summary.masteryStats.masteryRate}%）`));
        assert.ok(progress.includes(`width:${summary.masteryStats.masteryRate}%`));
        assert.ok(progress.includes(`background-color:${accentText}`));
        assert.doesNotMatch(progress, /class=|oklch|color-mix|var\(/);
      }
    }
  }
});

test('legacy workspace renders editable voice fallback without a browser Speech API', () => {
  const html = render(AiWorkspace, { student, subject: student.subject, report,
    mistakeText: report.originalQuestion, deductLesson: false, isGenerating: false });
  assert.match(html, /老师口述 30 秒（选填，让反馈更有温度）/);
  assert.match(html, /当前浏览器不支持网页语音录入，可直接点击下方输入框用手机输入法语音转文字/);
  assert.match(html, /<button type="button" disabled="" aria-pressed="false"[^>]*>/);
  assert.match(html, /<textarea id="teacher-voice-note"[^>]*><\/textarea>/);
});

test('history only offers mastery toggles on saved cards and clicking one never selects a report', () => {
  const reports = [{ ...report, id: 'legacy', isDraft: undefined },
    { ...report, id: 'mastered', isDraft: false, mastery_status: 'mastered' },
    { ...report, id: 'draft', isDraft: true }];
  const toggled = [], selected = [];
  const props = { student, reports, selectedReportId: 'legacy', onNew: noop,
    onSelect: (id) => selected.push(id), onToggleMastery: (id) => toggled.push(id) };
  const html = render(FeedbackHistory, props);
  assert.equal((html.match(/已掌握/g) ?? []).length, 1);
  assert.equal((html.match(/已攻克/g) ?? []).length, 1);
  const buttons = [];
  function walk(node) {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    if (node.type === 'button' && ['[ ] 已掌握', '[✓] 已攻克'].includes(node.props.children)) buttons.push(node);
    walk(node.props?.children);
  }
  walk(FeedbackHistory(props));
  let stopped = 0;
  buttons.forEach((button) => button.props.onClick({ stopPropagation() { stopped++; } }));
  assert.deepEqual(toggled, ['legacy', 'mastered']);
  assert.deepEqual(selected, []);
  assert.equal(stopped, 2);
});
