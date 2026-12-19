import { getClassGroups, getReportMistakes, UNASSIGNED_CLASS_ID } from './classBatch';
import type { WorkspaceData } from './storage';
import type { ClassGroup, Student } from '../types';

export type InstitutionRole = 'lecturer' | 'assistant';
export interface ClassDeliveryProgress {
  group: ClassGroup;
  deliveredStudentsCount: number;
  totalStudentsCount: number;
  completionPercent: number;
  undeliveredStudents: Student[];
}
export interface RenewalStudent extends Student { className: string }
const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** Current calendar week, Monday through today, in the teacher's local timezone.
 * A saved report is a delivery record, not confirmation of a WeChat message being sent.
 * Class-tagged feedback only counts for its class; legacy untagged feedback counts for current memberships.
 */
export function buildInstitutionDashboard(data: WorkspaceData, now = new Date(), role: InstitutionRole = 'lecturer') {
  const start = new Date(now);
  start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  const startDate = dateKey(start), endDate = dateKey(now);
  const groups = getClassGroups(data.students, data.classGroups).filter((group) => group.id !== UNASSIGNED_CLASS_ID || group.studentIds.length > 0);
  const recent = (studentId: string) => (data.reportsByStudent[studentId] ?? []).filter((report) =>
    !report.isDraft && report.date >= startDate && report.date <= endDate);
  const classProgress: ClassDeliveryProgress[] = groups.map((group) => {
    const members = data.students.filter((student) => group.studentIds.includes(student.id));
    const undeliveredStudents = members.filter((student) => !recent(student.id).some((report) => !report.classId || report.classId === group.id));
    const deliveredStudentsCount = members.length - undeliveredStudents.length;
    return { group, deliveredStudentsCount, totalStudentsCount: members.length,
      completionPercent: members.length ? Math.round(deliveredStudentsCount / members.length * 100) : 0, undeliveredStudents };
  });
  const renewalQueue: RenewalStudent[] = data.students.filter((student) => student.remainingLessons <= 2).map((student) => {
    const latest = (data.reportsByStudent[student.id] ?? []).filter((report) => !report.isDraft && report.date <= endDate)
      .map((report) => report.date).sort().reverse()[0];
    return { ...student, className: groups.filter((group) => group.studentIds.includes(student.id)).map((group) => group.name).join('、'),
      lastFeedbackDate: latest ?? student.lastFeedbackDate };
  }).sort((a, b) => a.remainingLessons - b.remainingLessons || a.name.localeCompare(b.name, 'zh-CN'));
  const recentMistakeHighlights = data.students.flatMap((student) => recent(student.id).flatMap((report) =>
    getReportMistakes(report).map((mistake) => ({ ...mistake, studentId: student.id, studentName: student.name, reportId: report.id, date: report.date }))))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  const undeliveredStudents = data.students.filter((student) => classProgress.some((progress) => progress.undeliveredStudents.some((item) => item.id === student.id)));
  const completedClasses = classProgress.filter((progress) => progress.totalStudentsCount > 0 && progress.completionPercent === 100).length;
  const summary = role === 'lecturer'
    ? { title: '主讲老师视图', description: `${completedClasses} 个班级已完成本周反馈，关注共性错因与后续巩固。`, focus: 'delivery' as const }
    : { title: '教务助教视图', description: `${renewalQueue.length} 名学生待续费跟进，${undeliveredStudents.length} 名学生待完成反馈。`, focus: 'renewal' as const };
  return { startDate, endDate, classProgress, renewalQueue, recentMistakeHighlights, undeliveredStudents, summary };
}
