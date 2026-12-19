import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

const bundled = await build({
  entryPoints: ['src/data/monthlySummary.ts'], bundle: true, write: false,
  platform: 'node', format: 'esm',
});
const { buildMonthlySummary, sortReportsByDate } = await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`
);

function report(id, patch = {}) {
  return {
    id, studentId: 'student-1', date: '2026-11-01', subject: '数学', lessonDeducted: 1,
    originalQuestion: `原题 ${id}`, errorCause: '审题不够细致', knowledgeTags: ['方程'],
    solutionSteps: ['设未知数', '列方程求解'], variants: [],
    performance: { focus: 4, standard: 3, interaction: 5, homework: 4 },
    teacherComment: '继续努力', nextStepPlan: '巩固练习', isDraft: false, ...patch,
  };
}

test('aggregates an unsorted stage across months, rounds each dimension, and keeps input immutable', () => {
  const reports = [
    report('latest', { date: '2026-12-02', lessonDeducted: 1.5, performance: { focus: 5, standard: 4, interaction: 4, homework: 3 } }),
    report('first', { date: '2026-10-29', lessonDeducted: 0.5 }),
    report('middle', { date: '2026-11-10', lessonDeducted: 0, performance: { focus: 4, standard: 4, interaction: 5, homework: 3 } }),
  ];
  const before = structuredClone(reports);
  reports.forEach((item) => { Object.freeze(item.knowledgeTags); Object.freeze(item.performance); Object.freeze(item); });
  Object.freeze(reports);
  const result = buildMonthlySummary(reports, '小青');
  assert.equal(result.periodLabel, '2026-10-29 至 2026-12-02');
  assert.equal(result.sessionCount, 3);
  assert.equal(result.totalLessonsDeducted, 2);
  assert.deepEqual(result.averagePerformance, { focus: 4.3, standard: 3.7, interaction: 4.7, homework: 3.3 });
  assert.deepEqual(result.recentMistakes.map((item) => item.id), ['latest', 'middle', 'first']);
  assert.match(result.summaryText, /小青.*3 次学习反馈/);
  assert.match(result.summaryText, /4.7 \/ 5/);
  assert.match(result.renewalRecommendation, /方程/);
  assert.deepEqual(reports, before);
});

test('excludes drafts from every summary field if any non-draft report exists; legacy reports are finalized', () => {
  const result = buildMonthlySummary([
    report('draft', { isDraft: true, date: '2027-01-30', lessonDeducted: 99, knowledgeTags: ['不应出现'], originalQuestion: '草稿原题' }),
    report('legacy', { isDraft: undefined, date: '2026-11-02' }),
  ]);
  assert.equal(result.sessionCount, 1);
  assert.equal(result.totalLessonsDeducted, 1);
  assert.equal(result.periodLabel, '2026-11-02 至 2026-11-02');
  assert.deepEqual(result.averagePerformance, { focus: 4, standard: 3, interaction: 5, homework: 4 });
  assert.deepEqual(result.knowledgeTagRanking, [{ tag: '方程', count: 1 }]);
  assert.deepEqual(result.recentMistakes.map((item) => item.id), ['legacy']);
  assert.equal(result.draftsOnly, false);
  assert.doesNotMatch(result.summaryText, /草稿|不应出现/);
});

test('draft-only history has zero saved feedback and no fabricated statistics', () => {
  const result = buildMonthlySummary([
    report('a', { isDraft: true, lessonDeducted: 0 }),
    report('b', { isDraft: true, lessonDeducted: 0, date: '2026-11-08', knowledgeTags: ['几何'] }),
  ]);
  assert.equal(result.sessionCount, 0);
  assert.equal(result.totalLessonsDeducted, 0);
  assert.equal(result.periodLabel, '暂无反馈记录');
  assert.equal(result.draftsOnly, true);
  assert.equal(result.knowledgeTagRanking.length, 0);
  assert.equal(result.recentMistakes.length, 0);
  assert.match(result.summaryText, /完成课堂反馈后/);
});

test('ranks tags by session frequency, trims blanks, deduplicates within a session, and resolves ties deterministically', () => {
  const reports = [
    report('a', { knowledgeTags: [' B ', 'A', 'B', '', '   ', 'C'] }),
    report('b', { knowledgeTags: ['B', 'A'] }),
    report('c', { knowledgeTags: ['B', 'C'] }),
  ];
  const expected = [{ tag: 'B', count: 3 }, { tag: 'A', count: 2 }, { tag: 'C', count: 2 }];
  assert.deepEqual(buildMonthlySummary(reports).knowledgeTagRanking, expected);
  assert.deepEqual(buildMonthlySummary([...reports].reverse()).knowledgeTagRanking, expected);
});

test('keeps only the three most recent meaningful mistakes, including image-only questions', () => {
  const result = buildMonthlySummary([
    report('old', { date: '2026-10-01' }),
    report('a', { date: '2026-11-01' }),
    report('b', { date: '2026-11-02' }),
    report('image', { date: '2026-11-03', originalQuestion: '', errorCause: '', mistakeImage: 'data:image/png;base64,fixture' }),
    report('blank', { date: '2026-11-04', originalQuestion: ' ', errorCause: '' }),
  ]);
  assert.deepEqual(result.recentMistakes.map((item) => item.id), ['image', 'b', 'a']);
  assert.equal(result.recentMistakes[0].mistakeImage, 'data:image/png;base64,fixture');
  assert.equal(result.sessionCount, 5);
});

test('empty history returns safe zero values and warm copy without fabricated performance', () => {
  const result = buildMonthlySummary([], '小青');
  assert.equal(result.periodLabel, '暂无反馈记录');
  assert.equal(result.sessionCount, 0);
  assert.deepEqual(result.masteryStats, { masteredCount: 0, totalMistakes: 0, masteryRate: 0 });
  assert.equal(result.totalLessonsDeducted, 0);
  assert.deepEqual(result.averagePerformance, { focus: 0, standard: 0, interaction: 0, homework: 0 });
  assert.deepEqual(result.knowledgeTagRanking, []);
  assert.deepEqual(result.recentMistakes, []);
  assert.equal(result.draftsOnly, false);
  assert.match(result.summaryText, /小青/);
  assert.match(result.renewalRecommendation, /先完成课堂反馈/);
  assert.doesNotMatch(JSON.stringify(result), /NaN|undefined|Infinity/);
});

test('mastery treats missing v1 status as pending and counts zero, partial and complete mastery', () => {
  const legacy = report('legacy');
  assert.equal(legacy.mastery_status, undefined);
  assert.equal(legacy.teacherVoiceNote, undefined);
  assert.deepEqual(buildMonthlySummary([legacy, report('pending', { mastery_status: 'pending' })]).masteryStats,
    { masteredCount: 0, totalMistakes: 2, masteryRate: 0 });
  const mastered = report('mastered', { mastery_status: 'mastered' });
  const partial = [legacy, report('pending', { mastery_status: 'pending' }), mastered];
  assert.deepEqual(buildMonthlySummary(partial).masteryStats,
    { masteredCount: 1, totalMistakes: 3, masteryRate: 33 });
  assert.deepEqual(buildMonthlySummary([mastered, report('second', { mastery_status: 'mastered' })]).masteryStats,
    { masteredCount: 2, totalMistakes: 2, masteryRate: 100 });
  assert.equal(legacy.mastery_status, undefined, 'aggregation never mutates legacy archives');
});

test('mastery uses the same aggregated reports as the rest of the stage summary', () => {
  const draft = report('draft', { isDraft: true, mastery_status: 'mastered' });
  assert.deepEqual(buildMonthlySummary([draft, report('saved')]).masteryStats,
    { masteredCount: 0, totalMistakes: 1, masteryRate: 0 });
  assert.deepEqual(buildMonthlySummary([report('draft-only', { isDraft: true })]).masteryStats,
    { masteredCount: 0, totalMistakes: 0, masteryRate: 0 });
});

test('tag-free and mistake-free reports still aggregate, with no empty knowledge-point claims', () => {
  const result = buildMonthlySummary([report('blank', { knowledgeTags: [], originalQuestion: '', errorCause: '' })], '  ');
  assert.equal(result.sessionCount, 1);
  assert.deepEqual(result.knowledgeTagRanking, []);
  assert.deepEqual(result.recentMistakes, []);
  assert.match(result.summaryText, /孩子/);
  assert.doesNotMatch(result.summaryText + result.renewalRecommendation, /「」|NaN|undefined/);
});

test('date ordering is deterministic for multiple reports on the same day without dropping any', () => {
  const reports = [report('b'), report('a')];
  assert.deepEqual(sortReportsByDate(reports).map((item) => item.id), ['a', 'b']);
  assert.deepEqual(reports.map((item) => item.id), ['b', 'a']);
  assert.equal(buildMonthlySummary(reports).sessionCount, 2);
});

test('subject header reflects only distinct saved subjects', () => {
  assert.equal(buildMonthlySummary([report('a', { subject: '物理' })]).subjectLabel, '物理');
  assert.equal(buildMonthlySummary([report('a'), report('b', { subject: '英语' })]).subjectLabel, '多学科综合');
  assert.equal(buildMonthlySummary([report('a'), report('draft', { subject: '英语', isDraft: true })]).subjectLabel, '数学');
  assert.equal(buildMonthlySummary([]).subjectLabel, '暂无已保存学科');
});
