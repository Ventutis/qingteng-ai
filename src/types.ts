export type SubjectType = '数学' | '英语' | '物理' | '化学' | '语文';

export type CommentStyle = 'encourage' | 'rigorous' | 'pragmatic';

export type LinkedStudyItem =
  | { kind: 'mistake'; subject: SubjectType; question: string; errorCause: string; knowledgeTags: string[] }
  | { kind: 'vocab'; title: string; words: { word: string; meaning: string }[] };

export type ReportTheme = 'emerald' | 'navy' | 'amber';

export interface HomeworkTask {
  id: string;
  subject: SubjectType | '综合';
  title: string;
  status: 'done' | 'revising' | 'todo';
  checkedByTeacher: boolean;
}

export interface StudyRoomLog {
  linkedStudyItem?: LinkedStudyItem;
  id: string;
  studentId: string;
  date: string;
  checkInTime: string;
  checkOutTime: string;
  tasks: HomeworkTask[];
  focusTags: string[];
  note: string;
}

export interface Student {
  id: string;
  name: string;
  grade: string;
  subject: SubjectType;
  remainingLessons: number;
  totalLessons: number;
  lastFeedbackDate: string;
  parentWechatNote?: string;
  isDemo?: boolean;
}

export interface VariantQuestion {
  id: string;
  title: string;
  content: string;
  hint: string;
  answer: string;
}

export interface ClassGroup {
  id: string;
  name: string;
  grade: string;
  subject: SubjectType;
  teacherName: string;
  studentIds: string[];
}

export interface MistakeItem {
  id: string;
  mistakeImage?: string;
  originalQuestion: string;
  errorCause: string;
  knowledgeTags: string[];
  solutionSteps: string[];
  variants: VariantQuestion[];
}

export interface BatchStudentOverride {
  /** Marks AI commentary so later observation edits invalidate it, while preserving manual comments. */
  commentGenerated?: boolean;
  performance: PerformanceScores;
  teacherVoiceNote: string;
  teacherComment: string;
  status: 'pending' | 'edited';
  attended: boolean;
  personalExtraMistake?: MistakeItem;
}

export interface ClassBatchSession {
  id: string;
  classId: string;
  date: string;
  sharedMistakes: MistakeItem[];
  studentOverrides: Record<string, BatchStudentOverride>;
  generationMode?: 'demo' | 'llm';
  /** Idempotent publication and lesson deductions, scoped to this lesson. */
  publishedReportIds?: Record<string, string>;
  lessonDeductedStudentIds?: string[];
}

export interface PerformanceScores {
  focus: number;        // 专注度 1-5
  standard: number;     // 解题规范 1-5
  interaction: number;  // 互动积极 1-5
  homework: number;     // 作业完成 1-5
}

export interface FeedbackReport {
  id: string;
  studentId: string;
  date: string;
  subject: SubjectType;
  lessonDeducted: number;
  mistakes?: MistakeItem[];
  classId?: string;
  mistakeImage?: string;
  originalQuestion: string;
  errorCause: string;
  knowledgeTags: string[];
  solutionSteps: string[];
  variants: VariantQuestion[];
  performance: PerformanceScores;
  teacherComment: string;
  teacherVoiceNote?: string;
  /** Missing in v1 archives; treat as pending. */
  mastery_status?: 'pending' | 'mastered';
  nextStepPlan: string;
  isDraft?: boolean;
  /** An intentional subject change preserved custom input; do not treat it as a legacy mismatch. */
  subjectInputPreserved?: boolean;
  generationMode?: 'demo' | 'llm';
  studentSnapshot?: Student;
  studioSnapshot?: Pick<StudioSettings, 'studioName' | 'teacherName' | 'slogan' | 'hideWatermark'>;
}

export interface StudioSettings {
  studioName: string;
  teacherName: string;
  slogan: string;
  /** Optional local PNG/JPEG data URL; absent in v1 archives. */
  wechatQrCode?: string;
  hideWatermark: boolean;
  showLessonBalanceInReports?: boolean;
  showLessonBalanceInMonthly?: boolean;
  planName: '免费体验版' | '个体老师版' | '工作室版';
  aiCreditsLeft: number;
  apiBaseUrl: string;
  apiKey: string;
  apiModel: string;
  activationCode?: string;
}
