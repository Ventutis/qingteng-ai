import { createInitialReport, DEMO_PRESETS, INITIAL_STUDENTS } from './presets';
import { UNASSIGNED_CLASS_ID } from './classBatch';
import { isWechatQrCode } from './wechatQrCode';
import { BatchStudentOverride, ClassBatchSession, ClassGroup, MistakeItem, FeedbackReport, HomeworkTask, ReportTheme, Student, StudioSettings, StudyRoomLog, SubjectType } from '../types';

export const STORAGE_KEY = 'qingteng-ai:workspace:v1';

export const DEFAULT_SETTINGS: StudioSettings = {
  studioName: '青藤学情 · 独立教研工作室',
  teacherName: '林老师',
  slogan: '每一道错题都闭环，让家长看得见的专业提分',
  hideWatermark: false,
  showLessonBalanceInReports: false,
  showLessonBalanceInMonthly: true,
  planName: '免费体验版',
  aiCreditsLeft: 10,
  apiBaseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  apiModel: 'gpt-4o-mini',
  activationCode: '',
};

export interface WorkspaceData {
  version: 1;
  updatedAt?: string;
  classGroups?: ClassGroup[];
  selectedClassId?: string;
  batchSessionsByClass?: Record<string, ClassBatchSession>;
  students: Student[];
  reportsByStudent: Record<string, FeedbackReport[]>;
  studyLogsByStudent?: Record<string, StudyRoomLog[]>;
  selectedStudentId: string;
  selectedReportIds: Record<string, string>;
  settings: StudioSettings;
  theme: ReportTheme;
}

type JsonObject = Record<string, unknown>;
const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const isSubject = (value: unknown): value is SubjectType =>
  ['数学', '英语', '物理', '化学', '语文'].includes(value as string);
const hasStrings = (value: JsonObject, keys: string[]) =>
  keys.every((key) => typeof value[key] === 'string');

function isStudent(value: unknown): value is Student {
  return isObject(value) && hasStrings(value, ['id', 'name', 'grade', 'lastFeedbackDate']) &&
    !!value.id && !!value.name && isSubject(value.subject) &&
    isCount(value.remainingLessons) && isCount(value.totalLessons) &&
    (value.isDemo === undefined || typeof value.isDemo === 'boolean') &&
    (value.parentWechatNote === undefined || typeof value.parentWechatNote === 'string');
}

export function isMistakeItem(value: unknown): value is MistakeItem {
  return isObject(value) && hasStrings(value, ['id', 'originalQuestion', 'errorCause']) && !!value.id &&
    (value.mistakeImage === undefined || typeof value.mistakeImage === 'string') &&
    ['knowledgeTags', 'solutionSteps'].every((key) => Array.isArray(value[key]) && value[key].every((item) => typeof item === 'string')) &&
    Array.isArray(value.variants) && value.variants.every((item) => isObject(item) && hasStrings(item, ['id', 'title', 'content', 'hint', 'answer']));
}
function isPerformance(value: unknown): boolean {
  return isObject(value) && ['focus', 'standard', 'interaction', 'homework'].every((key) =>
    isCount(value[key]) && value[key] >= 1 && value[key] <= 5);
}
function isBatchOverride(value: unknown): value is BatchStudentOverride {
  return isObject(value) && isPerformance(value.performance) && hasStrings(value, ['teacherVoiceNote', 'teacherComment']) &&
    (value.commentGenerated === undefined || typeof value.commentGenerated === 'boolean') &&
    ['pending', 'edited'].includes(value.status as string) && typeof value.attended === 'boolean' &&
    (value.personalExtraMistake === undefined || isMistakeItem(value.personalExtraMistake));
}

function isReport(value: unknown): value is FeedbackReport {
  if (!isObject(value) || !hasStrings(value, [
    'id', 'studentId', 'date', 'originalQuestion', 'errorCause', 'teacherComment', 'nextStepPlan',
  ]) || !value.id || !isSubject(value.subject) || !isCount(value.lessonDeducted)) return false;
  const performance = value.performance;
  return ['knowledgeTags', 'solutionSteps'].every((key) =>
    Array.isArray(value[key]) && value[key].every((item) => typeof item === 'string')) &&
    Array.isArray(value.variants) && value.variants.every((item) => isObject(item) &&
      hasStrings(item, ['id', 'title', 'content', 'hint', 'answer'])) &&
    isObject(performance) && ['focus', 'standard', 'interaction', 'homework'].every((key) =>
      isCount(performance[key]) && performance[key] >= 1 && performance[key] <= 5) &&
    (value.mistakeImage === undefined || typeof value.mistakeImage === 'string') &&
    (value.classId === undefined || typeof value.classId === 'string') &&
    (value.mistakes === undefined || (Array.isArray(value.mistakes) && value.mistakes.length <= 4 && value.mistakes.every(isMistakeItem) && new Set(value.mistakes.map((item) => item.id)).size === value.mistakes.length)) &&
    (value.teacherVoiceNote === undefined || typeof value.teacherVoiceNote === 'string') &&
    (value.mastery_status === undefined || value.mastery_status === 'pending' || value.mastery_status === 'mastered') &&
    (value.isDraft === undefined || typeof value.isDraft === 'boolean') &&
    (value.subjectInputPreserved === undefined || typeof value.subjectInputPreserved === 'boolean') &&
    (value.studentSnapshot === undefined || isStudent(value.studentSnapshot)) &&
    (value.studioSnapshot === undefined || (isObject(value.studioSnapshot) &&
      hasStrings(value.studioSnapshot, ['studioName', 'teacherName', 'slogan']) &&
      typeof value.studioSnapshot.hideWatermark === 'boolean'));
}

function isHomeworkTask(value: unknown): value is HomeworkTask {
  return isObject(value) && hasStrings(value, ['id', 'title']) && !!value.id &&
    (isSubject(value.subject) || value.subject === '综合') &&
    ['done', 'revising', 'todo'].includes(value.status as string) &&
    typeof value.checkedByTeacher === 'boolean';
}

export function isLinkedStudyItem(value: unknown): boolean {
  if (!isObject(value)) return false;
  if (value.kind === 'mistake') return isSubject(value.subject) && hasStrings(value, ['question', 'errorCause']) &&
    Array.isArray(value.knowledgeTags) && value.knowledgeTags.every((tag) => typeof tag === 'string');
  if (value.kind === 'vocab') return typeof value.title === 'string' && Array.isArray(value.words) &&
    value.words.length >= 5 && value.words.length <= 8 && value.words.every((word) => isObject(word) &&
      hasStrings(word, ['word', 'meaning']) && !!word.word && !!word.meaning) &&
    new Set(value.words.map((word) => (word.word as string).toLowerCase())).size === value.words.length;
  return false;
}

function isStudyRoomLog(value: unknown): value is StudyRoomLog {
  if (!isObject(value) || !hasStrings(value, [
    'id', 'studentId', 'date', 'checkInTime', 'checkOutTime', 'note',
  ]) || !value.id) return false;
  const date = value.date as string;
  const timestamp = Date.parse(`${date}T00:00:00Z`);
  return (value.linkedStudyItem === undefined || isLinkedStudyItem(value.linkedStudyItem)) && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString().slice(0, 10) === date &&
    [value.checkInTime, value.checkOutTime].every((time) =>
      time === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(time as string)) &&
    Array.isArray(value.tasks) && value.tasks.every(isHomeworkTask) &&
    new Set(value.tasks.map((task) => task.id)).size === value.tasks.length &&
    Array.isArray(value.focusTags) && value.focusTags.every((tag) => typeof tag === 'string');
}

export function createWorkspace(): WorkspaceData {
  return {
    version: 1,
    classGroups: [],
    students: INITIAL_STUDENTS.map((student) => ({ ...student })),
    reportsByStudent: Object.fromEntries(INITIAL_STUDENTS.map((student) =>
      [student.id, [createInitialReport(student)]])),
    selectedStudentId: INITIAL_STUDENTS[0].id,
    selectedReportIds: {},
    settings: { ...DEFAULT_SETTINGS },
    theme: 'emerald',
  };
}

// Validate persisted data before it reaches rendering (notably arrays and star scores).
export function parseWorkspace(raw: string): WorkspaceData {
  const value: unknown = JSON.parse(raw);
  if (!isObject(value) || value.version !== 1 || !Array.isArray(value.students) ||
      value.students.length === 0 || !value.students.every(isStudent) ||
      new Set(value.students.map((student) => student.id)).size !== value.students.length ||
      !isObject(value.reportsByStudent) || !isObject(value.settings)) {
    throw new Error('Invalid workspace data');
  }
  if (value.updatedAt !== undefined && (typeof value.updatedAt !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value.updatedAt) ||
      !Number.isFinite(Date.parse(value.updatedAt)))) throw new Error('Invalid workspace timestamp');
  const settings = { ...DEFAULT_SETTINGS };
  for (const key of ['studioName', 'teacherName', 'slogan', 'apiBaseUrl', 'apiKey', 'apiModel', 'activationCode'] as const) {
    if (typeof value.settings[key] === 'string') settings[key] = value.settings[key];
  }
  if (typeof value.settings.hideWatermark === 'boolean') settings.hideWatermark = value.settings.hideWatermark;
  // Older archives omit this field. Ignore malformed optional images without losing the archive.
  if (isWechatQrCode(value.settings.wechatQrCode)) settings.wechatQrCode = value.settings.wechatQrCode;
  if (typeof value.settings.showLessonBalanceInReports === 'boolean') {
    settings.showLessonBalanceInReports = value.settings.showLessonBalanceInReports;
  }
  if (typeof value.settings.showLessonBalanceInMonthly === 'boolean') settings.showLessonBalanceInMonthly = value.settings.showLessonBalanceInMonthly;
  if (isCount(value.settings.aiCreditsLeft)) settings.aiCreditsLeft = value.settings.aiCreditsLeft;
  if (['免费体验版', '个体老师版', '工作室版'].includes(value.settings.planName as string)) {
    settings.planName = value.settings.planName as StudioSettings['planName'];
  }
  const entries = value.students.map((student) => {
    const reports = (value.reportsByStudent as JsonObject)[student.id];
    if (!Array.isArray(reports) || !reports.every(isReport) ||
        reports.some((report) => report.studentId !== student.id) ||
        new Set(reports.map((report) => report.id)).size !== reports.length) {
      throw new Error('Invalid feedback history');
    }
    const sanitized = reports.map((report) => {
      // Repair old mislabeled samples, but keep intentional subject changes made by the current editor.
      const mismatchedPreset = Object.values(DEMO_PRESETS).some((preset) =>
        preset.originalQuestion === report.originalQuestion && preset.subject !== report.subject);
      if (report.isDraft === true && !report.mistakes?.length && !report.subjectInputPreserved && mismatchedPreset) {
        // Retain identity so selected history entries and cloud references stay valid.
        return { ...createInitialReport({ ...student, subject: report.subject }), id: report.id };
      }
      return report;
    });
    return [student.id, sanitized.length ? sanitized : [createInitialReport(student)]] as const;
  });
  const reportsByStudent = Object.fromEntries(entries);
  const selectedReportIds = Object.fromEntries(entries.map(([studentId, reports]) => {
    const selected = isObject(value.selectedReportIds) ? value.selectedReportIds[studentId] : undefined;
    return [studentId, reports.find((report) => report.id === selected)?.id ?? reports[0].id];
  }));
  let studyLogsByStudent: WorkspaceData['studyLogsByStudent'];
  if (Object.prototype.hasOwnProperty.call(value, 'studyLogsByStudent')) {
    if (!isObject(value.studyLogsByStudent)) throw new Error('Invalid study room history');
    const studentIds = new Set(value.students.map((student) => student.id));
    studyLogsByStudent = Object.fromEntries(Object.entries(value.studyLogsByStudent).map(([studentId, logs]) => {
      if (!studentIds.has(studentId) || !Array.isArray(logs) || !logs.every(isStudyRoomLog) ||
          logs.some((log) => log.studentId !== studentId) ||
          new Set(logs.map((log) => log.id)).size !== logs.length ||
          new Set(logs.map((log) => log.date)).size !== logs.length) {
        throw new Error('Invalid study room history');
      }
      return [studentId, logs];
    }));
  }
  // Unassigned is a derived group: legacy students and histories are never rewritten.
  const studentIds = new Set(value.students.map((student) => student.id));
  const classGroups: ClassGroup[] = value.classGroups === undefined ? [] : value.classGroups as ClassGroup[];
  if (!Array.isArray(classGroups) || !classGroups.every((group) =>
    isObject(group) && hasStrings(group, ['id', 'name', 'grade', 'teacherName']) && !!group.id && !!group.name.trim() &&
    group.id !== UNASSIGNED_CLASS_ID && isSubject(group.subject) && Array.isArray(group.studentIds) &&
    group.studentIds.every((id) => typeof id === 'string' && studentIds.has(id)) &&
    new Set(group.studentIds).size === group.studentIds.length) || new Set(classGroups.map((group) => group.id)).size !== classGroups.length) {
    throw new Error('Invalid class groups');
  }
  const classIds = new Set([UNASSIGNED_CLASS_ID, ...classGroups.map((group) => group.id)]);
  if (value.selectedClassId !== undefined && (typeof value.selectedClassId !== 'string' || !classIds.has(value.selectedClassId))) {
    throw new Error('Invalid selected class');
  }
  let batchSessionsByClass: Record<string, ClassBatchSession> | undefined;
  if (value.batchSessionsByClass !== undefined) {
    if (!isObject(value.batchSessionsByClass)) throw new Error('Invalid batch sessions');
    batchSessionsByClass = Object.fromEntries(Object.entries(value.batchSessionsByClass).map(([classId, session]) => {
      if (!classIds.has(classId) || !isObject(session) || !hasStrings(session, ['id', 'classId', 'date']) ||
        !session.id || session.classId !== classId || !/^\d{4}-\d{2}-\d{2}$/.test(session.date as string) ||
        !Number.isFinite(Date.parse(`${session.date}T00:00:00Z`)) || new Date(`${session.date}T00:00:00Z`).toISOString().slice(0, 10) !== session.date ||
        !Array.isArray(session.sharedMistakes) || session.sharedMistakes.length < 1 || session.sharedMistakes.length > 3 ||
        !session.sharedMistakes.every(isMistakeItem) || new Set(session.sharedMistakes.map((item) => item.id)).size !== session.sharedMistakes.length ||
        !isObject(session.studentOverrides) || !Object.entries(session.studentOverrides).every(([id, override]) => studentIds.has(id) && isBatchOverride(override)) ||
        (session.generationMode !== undefined && !['demo', 'llm'].includes(session.generationMode as string)) ||
        (session.publishedReportIds !== undefined && (!isObject(session.publishedReportIds) || !Object.entries(session.publishedReportIds).every(([id, reportId]) =>
          studentIds.has(id) && typeof reportId === 'string' && reportsByStudent[id].some((report) => report.id === reportId && report.classId === classId)))) ||
        (session.lessonDeductedStudentIds !== undefined && (!Array.isArray(session.lessonDeductedStudentIds) ||
          !session.lessonDeductedStudentIds.every((id) => typeof id === 'string' && studentIds.has(id)) ||
          new Set(session.lessonDeductedStudentIds).size !== session.lessonDeductedStudentIds.length))) {
        throw new Error('Invalid batch session');
      }
      return [classId, session as unknown as ClassBatchSession];
    }));
  }
  return {
    version: 1,
    classGroups,
    ...(value.updatedAt === undefined ? {} : { updatedAt: value.updatedAt as string }),
    ...(value.selectedClassId === undefined ? {} : { selectedClassId: value.selectedClassId as string }),
    ...(batchSessionsByClass === undefined ? {} : { batchSessionsByClass }),
    students: value.students,
    reportsByStudent,
    ...(studyLogsByStudent === undefined ? {} : { studyLogsByStudent }),
    selectedReportIds,
    selectedStudentId: value.students.find((student) => student.id === value.selectedStudentId)?.id ?? value.students[0].id,
    settings,
    theme: value.theme === 'navy' || value.theme === 'amber' ? value.theme : 'emerald',
  };
}

export function loadWorkspace(): { data: WorkspaceData; error: string | null } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return { data: raw === null ? createWorkspace() : parseWorkspace(raw), error: null };
  } catch {
    return {
      data: createWorkspace(),
      error: '无法读取本地数据，已打开临时工作区。原存档未覆盖；请检查浏览器存储后重新加载。',
    };
  }
}

export function saveWorkspace(data: WorkspaceData): string | null {
  try {
    // One atomic write keeps histories, balances and credits consistent on reload.
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return null;
  } catch {
    return '本地保存失败（存储空间不足或被禁用）。本次修改尚未保存，请勿关闭或刷新页面。';
  }
}
