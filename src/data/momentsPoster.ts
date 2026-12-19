import type { FeedbackReport, Student, SubjectType } from '../types';
import { PERFORMANCE_DIMENSIONS, type MonthlySummary } from './monthlySummary';

/** Explicit public projection. Never spread a report or attach its source to this object. */
export interface MomentsPosterData {
  kind: 'daily' | 'monthly';
  period: string;
  studentName: string;
  subject: SubjectType;
  highlights: string[];
  teacherMessage: string;
}

// Free-form comments can mix praise, diagnoses, questions and personal details in one sentence.
// Extract only known positive sentiments into authored encouragement, never raw sentences.
// This deliberately sacrifices verbatim wording to keep arbitrary private text out of a public PNG.
function positiveMessage(comment: string): string {
  const encouragements = [
    { cue: /专注|认真|用心/, text: '愿你带着这份专注与认真，享受每一次探索的过程。' },
    { cue: /主动|积极|勇敢|自信/, text: '愿你继续勇敢表达、主动探索，在学习中遇见更自信的自己。' },
    { cue: /进步|提升|成长|积累/, text: '每一步踏实的积累，都在为成长蓄力。期待与你一起见证更多进步。' },
    { cue: /感谢|陪伴|耐心/, text: '感谢一路的耐心与陪伴，愿每一次学习都成为温暖的成长记忆。' },
  ];
  return encouragements.find(({ cue }) => cue.test(comment))?.text
    ?? '每一份努力都值得被看见。老师会陪你按自己的节奏，踏实向前，自信成长。';
}

export function buildMomentsPoster(
  source: FeedbackReport | MonthlySummary,
  student: Pick<Student, 'name' | 'subject'>,
): MomentsPosterData {
  const monthly = 'periodLabel' in source;
  const performance = monthly ? source.averagePerformance : source.performance;
  const mastered = monthly ? source.masteryStats.masteredCount : source.mastery_status === 'mastered' ? 1 : 0;
  const highlights: string[] = [];
  if (mastered > 0) highlights.push(monthly ? `本月收获 ${mastered} 次知识掌握的突破` : '今天收获了一次知识掌握的突破');
  for (const { key, label } of [...PERFORMANCE_DIMENSIONS].sort((a, b) => performance[b.key] - performance[a.key])) {
    // Low scores never become praise or public warnings. Do not publish numeric ratings.
    if (performance[key] >= 4) highlights.push(`${label}表现出色，值得为这份努力喝彩`);
  }
  if (!highlights.length) highlights.push('每一步学习积累，都值得被看见');
  return {
    kind: monthly ? 'monthly' : 'daily',
    period: monthly ? source.periodLabel : source.date,
    studentName: student.name,
    subject: monthly ? student.subject : source.subject,
    highlights: highlights.slice(0, 2),
    teacherMessage: positiveMessage(monthly ? source.summaryText : source.teacherComment),
  };
}
