import { formatMathPlainText } from '../utils/mathText';
import { getReportMistakes } from './classBatch';
import type { FeedbackReport, LinkedStudyItem } from '../types';
import type { HomeworkTask, Student, StudioSettings, StudyRoomLog } from '../types';

export const HOMEWORK_STATUS_LABELS: Record<HomeworkTask['status'], string> = {
  todo: '待完成', revising: '订正中', done: '已完成',
};

export const FOCUS_TAGS = ['独立高效', '书写工整', '错题已清零', '主动提问', '需偶尔提醒'];

/** One deterministic, empty log per student/calendar day; no clock, randomness or mutations. */
export function createDefaultStudyLog(student: Student, date: string): StudyRoomLog {
  return {
    id: `study-${student.id}-${date}`, studentId: student.id, date,
    checkInTime: '', checkOutTime: '', tasks: [], focusTags: [], note: '',
  };
}

export function computeCompletionStats(tasks: readonly HomeworkTask[]) {
  const total = tasks.length;
  const done = tasks.filter((task) => task.status === 'done').length;
  return { done, total, percent: total ? Math.round(done / total * 100) : 0 };
}

export function formatWechatSummary(student: Student, log: StudyRoomLog, settings: StudioSettings): string {
  const { done, total, percent } = computeCompletionStats(log.tasks);
  return formatMathPlainText([
    `【${settings.studioName} · 今日晚托安心日报】`,
    `学生：${student.name}（${student.grade}）`,
    `日期：${log.date}`,
    ...(settings.showLessonBalanceInReports ? [`剩余课时：${student.remainingLessons} 节`] : []),
    `到校：${log.checkInTime || '未打卡'} ｜ 离校：${log.checkOutTime || '未打卡'}`,
    '',
    `作业完成：${done}/${total} 项（${percent}%）`,
    ...(total ? log.tasks.map((task, index) =>
      `${index + 1}. [${task.subject}] ${task.title} · ${HOMEWORK_STATUS_LABELS[task.status]} · ${task.checkedByTeacher ? '老师已核验' : '待老师核验'}`,
    ) : ['暂未添加作业']),
    '',
    `专注表现：${log.focusTags.length ? log.focusTags.join('、') : '待老师记录'}`,
    `老师寄语：${log.note.trim() || '待老师补充'}`,
    ...(log.linkedStudyItem ? ['', '今日重点学情巩固：', formatLinkedStudyItem(log.linkedStudyItem)] : []),
    ...(settings.showLessonBalanceInReports && student.remainingLessons <= 3 ? [
      '', `续课温馨提醒：当前剩余 ${student.remainingLessons} 节课。如需继续伴学，欢迎提前与老师沟通续课与到校安排。`,
    ] : []),
    '', `${settings.teacherName} · ${settings.studioName}`,
    ...(settings.slogan.trim() ? [settings.slogan] : []),
    ...(!settings.hideWatermark ? ['青藤学情 AI · 私密家校反馈'] : []),
  ].join('\n'));
}


export function formatLinkedStudyItem(item: LinkedStudyItem): string {
  return item.kind === 'mistake'
    ? `${item.subject}错题：${item.question}\n巩固方向：${item.errorCause}\n知识点：${item.knowledgeTags.join('、') || '待补充'}`
    : `${item.title}：${item.words.map(({ word, meaning }) => `${word}（${meaning}）`).join('；')}`;
}

export function getStudyMistakeOptions(studentId: string, date: string, reports: FeedbackReport[], currentReport?: FeedbackReport) {
  const source = [...reports.filter((report) => !report.isDraft), ...(currentReport ? [currentReport] : [])]
    .filter((report) => report.studentId === studentId && report.date <= date)
    .sort((a, b) => b.date.localeCompare(a.date));
  const seen = new Set<string>();
  return source.flatMap((report) => getReportMistakes(report).flatMap((mistake) => {
    if (!mistake.originalQuestion.trim()) return [];
    const key = JSON.stringify([report.subject, mistake.originalQuestion, mistake.errorCause]);
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ id: key, date: report.date, item: { kind: 'mistake' as const, subject: report.subject,
      question: mistake.originalQuestion, errorCause: mistake.errorCause, knowledgeTags: [...mistake.knowledgeTags] } }];
  }));
}
