import type { FeedbackReport, PerformanceScores } from '../types';

export const PERFORMANCE_DIMENSIONS: { key: keyof PerformanceScores; label: string }[] = [
  { key: 'focus', label: '课堂专注' },
  { key: 'standard', label: '解题规范' },
  { key: 'interaction', label: '课堂互动' },
  { key: 'homework', label: '作业完成' },
];

export interface MonthlySummary {
  periodLabel: string;
  subjectLabel: string;
  sessionCount: number;
  totalLessonsDeducted: number;
  averagePerformance: PerformanceScores;
  masteryStats: { masteredCount: number; totalMistakes: number; masteryRate: number };
  knowledgeTagRanking: { tag: string; count: number }[];
  recentMistakes: Pick<FeedbackReport, 'id' | 'date' | 'subject' | 'originalQuestion' | 'errorCause' | 'mistakeImage'>[];
  summaryText: string;
  renewalRecommendation: string;
  draftsOnly: boolean;
}

/** Reports use ISO calendar dates (YYYY-MM-DD); sorting never mutates caller data. */
export function sortReportsByDate(reports: readonly FeedbackReport[]): FeedbackReport[] {
  return [...reports].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/** A stage spans all supplied reports, not an implicit calendar-month filter.
 * Tags count once per session; equal counts use tag order for deterministic output.
 * No history produces zero scores (displayed as “暂无” by the UI), never NaN.
 */
export function buildMonthlySummary(reports: readonly FeedbackReport[], studentName = '孩子'): MonthlySummary {
  const finalized = reports.filter((report) => !report.isDraft);
  const selected = sortReportsByDate(finalized);
  const sessionCount = selected.length;
  const masteredCount = selected.filter((report) => report.mastery_status === 'mastered').length;
  const masteryStats = {
    masteredCount,
    totalMistakes: sessionCount,
    masteryRate: sessionCount > 0 ? Math.round(masteredCount / sessionCount * 100) : 0,
  };
  const draftsOnly = reports.length > 0 && finalized.length === 0;
  const subjects = [...new Set(selected.map((report) => report.subject))];
  const subjectLabel = subjects.length === 1 ? subjects[0] : subjects.length > 1 ? '多学科综合' : '暂无已保存学科';
  const averagePerformance: PerformanceScores = { focus: 0, standard: 0, interaction: 0, homework: 0 };
  for (const { key } of PERFORMANCE_DIMENSIONS) {
    averagePerformance[key] = sessionCount
      ? Math.round(selected.reduce((sum, report) => sum + report.performance[key], 0) / sessionCount * 10) / 10
      : 0;
  }
  const totalLessonsDeducted = Math.round(selected.reduce((sum, report) => sum + report.lessonDeducted, 0) * 100) / 100;
  const counts = new Map<string, number>();
  for (const report of selected) {
    for (const tag of new Set(report.knowledgeTags.map((tag) => tag.trim()).filter(Boolean))) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  const knowledgeTagRanking = [...counts].map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
  const recentMistakes = [...selected].reverse()
    .filter((report) => report.originalQuestion.trim() || report.mistakeImage || report.errorCause.trim())
    .slice(0, 3)
    .map(({ id, date, subject, originalQuestion, errorCause, mistakeImage }) =>
      ({ id, date, subject, originalQuestion, errorCause, mistakeImage }));
  const periodLabel = sessionCount ? `${selected[0].date} 至 ${selected[sessionCount - 1].date}` : '暂无反馈记录';
  const name = studentName.trim() || '孩子';
  const strongest = [...PERFORMANCE_DIMENSIONS].sort((a, b) => averagePerformance[b.key] - averagePerformance[a.key])[0];
  const focus = knowledgeTagRanking.slice(0, 3).map(({ tag }) => `「${tag}」`).join('、');
  const summaryText = sessionCount
    ? `${draftsOnly ? '以下为草稿阶段回顾，待老师确认。' : ''}亲爱的家长，本阶段我们为${name}记录了 ${sessionCount} 次学习反馈。${strongest.label}平均为 ${averagePerformance[strongest.key].toFixed(1)} / 5 分。${focus ? `接下来可以多关注${focus}，通过原题重做与同类练习逐步巩固。` : '接下来我们会结合课堂观察，继续记录需要巩固的知识点。'}感谢您耐心陪伴，让我们一起把每一次练习变成踏实的积累。`
    : `亲爱的家长，期待与您一起记录${name}的学习成长。完成课堂反馈后，这里会呈现阶段表现与巩固建议。`;
  const renewalRecommendation = sessionCount
    ? `下一阶段建议${focus ? `围绕${focus}` : '结合课堂反馈'}，按“原题重做—变式练习—阶段复测”的节奏安排学习。您可与老师沟通学习目标、合适的课时及续课安排，我们会结合${name}的实际掌握情况一起制定计划。`
    : '建议先完成课堂反馈，与老师了解当前学习情况后，再共同商量下一阶段的学习目标与课时安排。';
  return { periodLabel, subjectLabel, sessionCount, totalLessonsDeducted, averagePerformance, masteryStats, knowledgeTagRanking,
    recentMistakes, summaryText, renewalRecommendation, draftsOnly };
}
