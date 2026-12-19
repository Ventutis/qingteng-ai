import type { Student, StudioSettings } from '../types';

export const WECHAT_CATEGORIES = [
  { id: 'renewal', label: '续费提醒', title: '课时不足优雅续费提醒' },
  { id: 'trial', label: '试听跟进', title: '试听课后专业跟进' },
  { id: 'exam', label: '考前沟通', title: '考前冲刺阶段沟通' },
  { id: 'progress', label: '进步喜报', title: '进步喜报与自然转介绍' },
  { id: 'homework', label: '家校协同', title: '作业拖拉/分心家校协同' },
  { id: 'monthly', label: '月度报告', title: '月度成长报告发送配套开场白' },
] as const;

export type WechatCategory = typeof WECHAT_CATEGORIES[number]['id'];
export interface WechatTemplate { id: WechatCategory; label: string; title: string; text: string }

/** Bracketed observations are deliberately left for the teacher to verify and personalize. */
export function createWechatTemplates(
  student: Pick<Student, 'name' | 'grade' | 'subject' | 'remainingLessons'>,
  settings: Pick<StudioSettings, 'teacherName'>,
): WechatTemplate[] {
  const { name, grade, subject, remainingLessons } = student;
  const greeting = `${name}家长您好，我是${settings.teacherName}。`;
  const balance = `目前课时记录剩余 ${remainingLessons} 课时`;
  const messages: Record<WechatCategory, string> = {
    renewal: `${greeting}\n\n和您同步一下${name}的${grade}${subject}学习安排：${balance}。接下来我建议先围绕【待填写：具体学习目标】做好巩固，再根据孩子的掌握情况调整节奏。\n\n提前和您说一声，方便您安排时间。如果您有继续学习的计划，我可以把后续的课程内容和费用明细发您看看；也欢迎聊聊孩子最近的感受。您按家庭安排考虑就好，我们先把眼前每一节课上扎实。`,
    trial: `${greeting}\n\n想和您聊聊${name}这次${grade}${subject}试听课的情况。我观察到【待填写：一个真实的课堂表现或答题细节】，目前比较适合先练习【待填写：一个具体方法】，下次可以用一道同类题看看是否掌握。\n\n${balance}，具体课程安排我们可以一起核对。也想听听孩子回家后的感受：哪些部分听得清楚，哪里还觉得吃力？您方便时告诉我就好，我会据此调整建议，是否继续由您和孩子商量决定。`,
    exam: `${greeting}\n\n临近考试，${name}的${grade}${subject}复习建议先抓住【待填写：最需要巩固的知识点】，每天留一小段时间回看错题，再用限时练习熟悉答题节奏，不急着一味增加题量。\n\n${balance}，我会结合现有课时和考试时间安排重点。家里可以帮忙保持稳定作息，练习后先问问孩子“哪一步比昨天清楚了”。如果最近压力比较大，也请和我说，我们一起把节奏调到孩子能承受的程度。`,
    progress: `${greeting}\n\n想和您分享${name}在${grade}${subject}学习中的一个小进步：【待填写：有记录可核实的前后变化】。这背后是孩子在【待填写：具体行动】上的坚持，很值得被看见！我们下一步继续巩固【待填写：小目标】。\n\n${balance}，后续会继续记录孩子的变化。谢谢您在家里的支持。如果身边恰好有家长也在关注这方面的学习方法，欢迎把我的联系方式转给对方，先交流也可以；不用特意推荐，孩子自己的学习节奏最重要。`,
    homework: `${greeting}\n\n想和您一起看看${name}最近的${grade}${subject}作业节奏。我留意到【待填写：具体任务、用时或分心情境】，想先了解是题目卡住、任务太多，还是环境影响，不急着给孩子贴标签。\n\n我们可以试一周：把作业拆成两三小段，每完成一段勾选一次，手机暂放远一点；卡住的题先做标记，我来帮助梳理。${balance}，课上也会结合具体作业练习这个方法。您方便时告诉我家里的观察，我们再一起微调，尽量少催促、多给明确的小步骤。`,
    monthly: `${greeting}\n\n这份是${name}本月的${grade}${subject}成长报告，记录了【待填写：本月学习内容】、【待填写：可核实的进步】和【待填写：还需要巩固的地方】。您可以先看“下阶段小目标”，再和孩子一起挑一项最想做到的事。\n\n${balance}，下阶段安排会结合孩子的实际掌握情况来定。报告是帮助我们了解学习过程的参考，也欢迎您补充孩子在家里的状态。您方便时看就好，有任何疑问我们再慢慢聊。`,
  };
  return WECHAT_CATEGORIES.map((category) => ({ ...category, text: messages[category.id] }));
}
