import type { CommentStyle, PerformanceScores, Student } from '../types';

export const COMMENT_STYLES = ['encourage', 'rigorous', 'pragmatic'] as const;
export const COMMENT_STYLE_LABELS: Record<CommentStyle, string> = {
  encourage: '鼓励成长型', rigorous: '严谨细致型', pragmatic: '务实提分型',
};
export function getBatchCommentStyle(index: number): CommentStyle {
  return COMMENT_STYLES[Math.abs(Math.trunc(index)) % COMMENT_STYLES.length];
}
export function commentStylePrompt(style?: CommentStyle): string {
  if (!style || !COMMENT_STYLES.includes(style)) return '';
  const directions = {
    encourage: '鼓励成长型：以具体观察到的努力开篇，用舒缓长短句、陪伴与成长词汇，再提出一个可达成的小目标。',
    rigorous: '严谨细致型：以本次学习证据开篇，用分层短句，按观察—诊断—验证组织，使用条件、步骤、检验等精准词汇。',
    pragmatic: '务实提分型：以本次优先解决的问题开篇，用简洁行动句，按目标—练法—复测组织，使用重做、检查、巩固等词汇。',
  };
  return `\ncommentStyle=${style}。${directions[style]}严格围绕该生个人 teacherVoiceNote 和四项评分差异写作；无观察时只引用评分与题目，不编造进步。开场钩子、句式节奏、词汇都必须匹配风格；禁止只替换姓名后复用全班相同段落。`;
}

/** Local synthesis uses only supplied observations and ratings, never invented classroom events. */
export function synthesizeBatchComment(student: Student, performance: PerformanceScores, note: string, style: CommentStyle, questionCount: number): string {
  const dimensions = [['focus', '专注'], ['standard', '解题规范'], ['interaction', '互动'], ['homework', '作业完成']] as const;
  const weakest = [...dimensions].sort((a, b) => performance[a[0]] - performance[b[0]])[0];
  const ratings = dimensions.map(([key, label]) => `${label}${performance[key]}/5`).join('、');
  const observation = note.trim() ? `老师记录：“${note.trim()}”` : `本次记录：${ratings}`;
  const target = `${weakest[1]}（${performance[weakest[0]]}/5）`;
  if (style === 'encourage') return `${student.name}，我们从今天的真实记录看起。${observation}。先把${target}作为下一步的小目标，陪你逐步重做这 ${questionCount} 道错题，再用同类练习看看哪些步骤更稳了。`;
  if (style === 'rigorous') return `${student.name}本次学习核对：${observation}。四项评分为${ratings}。诊断重点：${target}。请逐题写明条件与依据，完成 ${questionCount} 道原题后检验关键步骤；下次以同类练习复核。`;
  return `${student.name}下一次练习先抓${target}。依据是：${observation}。行动分两步：重做本次 ${questionCount} 道错题，标出易失分处；再独立完成同类练习。下次课复测，确认问题是否解决。`;
}
