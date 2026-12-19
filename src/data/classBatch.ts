import { getBatchCommentStyle, synthesizeBatchComment } from './commentStyles';
import type { BatchStudentOverride, ClassBatchSession, ClassGroup, FeedbackReport, MistakeItem, Student } from '../types';
import type { WorkspaceData } from './storage';

export const UNASSIGNED_CLASS_ID = '__unassigned__';
export function getReportMistakes(report: FeedbackReport): MistakeItem[] {
  if (report.mistakes?.length) return report.mistakes;
  return [{ id: `${report.id}-mistake`, mistakeImage: report.mistakeImage,
    originalQuestion: report.originalQuestion, errorCause: report.errorCause,
    knowledgeTags: report.knowledgeTags, solutionSteps: report.solutionSteps, variants: report.variants }];
}
export function getClassGroups(students: Student[], groups: ClassGroup[] = []): ClassGroup[] {
  const assigned = new Set(groups.flatMap((group) => group.studentIds));
  return [...groups, { id: UNASSIGNED_CLASS_ID, name: '未分班学生', grade: '', subject: students[0]?.subject ?? '数学',
    teacherName: '', studentIds: students.filter((student) => !assigned.has(student.id)).map((student) => student.id) }];
}
export function filterLowLessonStudents(students: Student[]): Student[] {
  return students.filter((student) => student.remainingLessons <= 2);
}
export function deductBatchLessons(students: Student[], attendedStudentIds: string[]): Student[] {
  const attended = new Set(attendedStudentIds);
  return students.map((student) => attended.has(student.id) && student.remainingLessons > 0
    ? { ...student, remainingLessons: student.remainingLessons - 1 } : student);
}
export function createMistake(): MistakeItem {
  return { id: `mistake-${crypto.randomUUID()}`, originalQuestion: '', errorCause: '', knowledgeTags: [], solutionSteps: [], variants: [] };
}
export function createStudentOverride(): BatchStudentOverride {
  return { performance: { focus: 4, standard: 4, interaction: 4, homework: 4 },
    teacherVoiceNote: '', teacherComment: '', status: 'pending', attended: true };
}
export function updateStudentOverride(current: BatchStudentOverride, patch: Partial<BatchStudentOverride>): BatchStudentOverride {
  const editedComment = patch.teacherComment !== undefined;
  const editedEvidence = patch.teacherVoiceNote !== undefined || patch.performance !== undefined;
  return { ...current, ...patch, status: 'edited',
    ...(editedComment ? { commentGenerated: false } : current.commentGenerated && editedEvidence
      ? { teacherComment: '', commentGenerated: false } : {}) };
}
/** Baselines do not count as individual edits or invalidate a teacher's handwritten comment. */
export function applyPerformanceToPendingStudents(session: ClassBatchSession, members: Student[], activeId: string): ClassBatchSession {
  if (!members.some((student) => student.id === activeId)) return session;
  const performance = session.studentOverrides[activeId]?.performance ?? createStudentOverride().performance;
  const studentOverrides = { ...session.studentOverrides };
  for (const student of members) {
    if (student.id === activeId || studentOverrides[student.id]?.status === 'edited') continue;
    const current = studentOverrides[student.id] ?? createStudentOverride();
    studentOverrides[student.id] = { ...current, performance: { ...performance }, status: 'pending',
      ...(current.commentGenerated ? { commentGenerated: false, teacherComment: '' } : {}) };
  }
  return { ...session, studentOverrides };
}
export function createBatchSession(classId: string): ClassBatchSession {
  return { id: `batch-${crypto.randomUUID()}`, classId, date: new Date().toLocaleDateString('sv-SE'),
    sharedMistakes: [createMistake()], studentOverrides: {} };
}

/** One atomic update preserves history and ensures repeated sync never charges twice. */
export function publishClassBatch(data: WorkspaceData, group: ClassGroup, session: ClassBatchSession, deduct: boolean): WorkspaceData {
  if (session.classId !== group.id || session.sharedMistakes.length < 1 || session.sharedMistakes.length > 3) {
    throw new Error('班级或共性错题数量无效');
  }
  const members = data.students.filter((student) => group.studentIds.includes(student.id));
  if (!members.length) throw new Error('请先向班级添加学生');
  const demo = session.generationMode === 'demo';
  const charged = new Set(session.lessonDeductedStudentIds ?? []);
  const chargeNow = deduct && !demo ? members.filter((student) =>
    (session.studentOverrides[student.id]?.attended ?? true) && !charged.has(student.id) && student.remainingLessons > 0).map((student) => student.id) : [];
  chargeNow.forEach((id) => charged.add(id));
  const updatedStudents = deductBatchLessons(data.students, chargeNow).map((student) =>
    !demo && group.studentIds.includes(student.id) ? { ...student, lastFeedbackDate: session.date } : student);
  const reportsByStudent = { ...data.reportsByStudent };
  const selectedReportIds = { ...data.selectedReportIds };
  const publishedReportIds = { ...session.publishedReportIds };
  for (const member of members) {
    const override = session.studentOverrides[member.id] ?? createStudentOverride();
    const mistakes = structuredClone([...session.sharedMistakes, ...(override.personalExtraMistake ? [override.personalExtraMistake] : [])]);
    if (!demo && mistakes.some((mistake) => (!mistake.originalQuestion.trim() && !mistake.mistakeImage) || !mistake.errorCause.trim() || !mistake.solutionSteps.some((step) => step.trim()))) {
      throw new Error('请完成每道错题的题干、错因和分步解析，再同步反馈');
    }
    const first = mistakes[0];
    const id = publishedReportIds[member.id] ?? `rep-${crypto.randomUUID()}`;
    const previous = reportsByStudent[member.id]?.find((report) => report.id === id);
    const saved: FeedbackReport = {
      ...first, id, studentId: member.id, classId: group.id, date: session.date, subject: group.subject,
      mistakes, performance: { ...override.performance }, teacherVoiceNote: override.teacherVoiceNote,
      teacherComment: override.teacherComment.trim() || synthesizeBatchComment(member, override.performance, override.teacherVoiceNote, getBatchCommentStyle(group.studentIds.indexOf(member.id)), mistakes.length),
      nextStepPlan: '完成配套 A4 错题单的原题重做与同类变式，下次课复测。',
      lessonDeducted: charged.has(member.id) ? 1 : 0, isDraft: demo,
      ...(session.generationMode ? { generationMode: session.generationMode } : {}), mastery_status: previous?.mastery_status ?? 'pending',
      studentSnapshot: { ...updatedStudents.find((student) => student.id === member.id)! },
      studioSnapshot: { studioName: data.settings.studioName, teacherName: group.teacherName || data.settings.teacherName,
        slogan: data.settings.slogan, hideWatermark: data.settings.hideWatermark },
    };
    reportsByStudent[member.id] = [saved, ...(reportsByStudent[member.id] ?? []).filter((report) => report.id !== id)];
    selectedReportIds[member.id] = publishedReportIds[member.id] = id;
  }
  return { ...data, students: updatedStudents, reportsByStudent, selectedReportIds,
    selectedStudentId: group.studentIds.includes(data.selectedStudentId) ? data.selectedStudentId : members[0].id,
    selectedClassId: group.id, batchSessionsByClass: { ...data.batchSessionsByClass,
      [group.id]: { ...session, publishedReportIds, lessonDeductedStudentIds: [...charged] } } };
}
