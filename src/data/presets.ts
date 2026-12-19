import { FeedbackReport, Student, SubjectType } from '../types';

export const INITIAL_STUDENTS: Student[] = [
  {
    id: 'stu-1',
    isDemo: true,
    name: '林子轩',
    grade: '初三',
    subject: '数学',
    remainingLessons: 2,
    totalLessons: 20,
    lastFeedbackDate: '2026-12-08',
    parentWechatNote: '林妈妈（关注中考压轴提分）',
  },
];

export interface DemoPreset {
  id: string;
  label: string;
  subject: SubjectType;
  originalQuestion: string;
  errorCause: string;
  knowledgeTags: string[];
  solutionSteps: string[];
  variants: {
    id: string;
    title: string;
    content: string;
    hint: string;
    answer: string;
  }[];
  teacherComment: string;
  nextStepPlan: string;
}

export const DEMO_PRESETS: Record<string, DemoPreset> = {
  math: {
    id: 'math',
    label: '初三数学 · 二次函数区间最值',
    subject: '数学',
    originalQuestion:
      '已知二次函数 $y = x^2 - 4x + 3$，当自变量 $x$ 的取值范围为 $0 \\le x \\le 3$ 时，求函数 $y$ 的最大值与最小值之差。',
    errorCause:
      '直接代入区间端点 $x = 0$ 和 $x = 3$ 计算，忽略了抛物线对称轴 $x = 2$ 落在给定区间 $[0, 3]$ 内部，导致最小值漏算顶点值。',
    knowledgeTags: ['二次函数配方', '定轴动区间/定区间最值', '数形结合'],
    solutionSteps: [
      '配方求顶点：$y = (x - 2)^2 - 1$，抛物线开口向上，对称轴为直线 $x = 2$，顶点坐标为 $(2, -1)$。',
      '判断对称轴位置：因为 $2 \\in [0, 3]$，所以函数在顶点 $x = 2$ 处取得最小值，$y_{\\min} = -1$。',
      '比较端点距离：端点 $x = 0$ 到对称轴距离为 $|0 - 2| = 2$，端点 $x = 3$ 到对称轴距离为 $|3 - 2| = 1$；开口向上离对称轴越远值越大，故在 $x = 0$ 处取得最大值 $y_{\\max} = 3$。',
      '计算差值：$y_{\\max} - y_{\\min} = 3 - (-1) = 4$。',
    ],
    variants: [
      {
        id: 'v-m-1',
        title: '变式题 1（同考点巩固）',
        content:
          '已知二次函数 $y = -x^2 + 2x + 3$，当 $-1 \\le x \\le 2$ 时，求该函数的最大值与最小值。',
        hint: '先配方确定开口方向与对称轴 $x = 1$，再检查对称轴是否在 $[-1, 2]$ 内。',
        answer: '开口向下，对称轴 $x = 1 \\in [-1, 2]$，故 $x = 1$ 时 $y_{\\max} = 4$；$x = -1$ 离对称轴最远，$y_{\\min} = 0$。',
      },
      {
        id: 'v-m-2',
        title: '变式题 2（进阶拔高）',
        content:
          '已知函数 $y = x^2 - 6x + 5$ 在区间 $[1, m]$ 上的最小值为 $-4$，最大值为 $0$，求实数 $m$ 的取值范围。',
        hint: '画出草图，顶点 $(3, -4)$ 必须在区间内，且右端点不能超过与 $x = 1$ 对称的点 $x = 5$。',
        answer: '对称轴 $x = 3$，$y(1) = 0$ 且 $y(5) = 0$，故 $3 \\le m \\le 5$。',
      },
    ],
    teacherComment:
      '本节样例聚焦二次函数区间最值。建议先检查对称轴是否落在区间内，再比较端点值与顶点值。请按实际课堂表现编辑，配合同类练习，稳步攻克这类易错题。',
    nextStepPlan:
      '1. 明晚前独立完成打印单上的 2 道同类变式题；2. 下节课重点攻克“含参数二次函数最值讨论”。',
  },
  english: {
    id: 'english',
    label: '高二英语 · 非谓语动词与定语从句辨析',
    subject: '英语',
    originalQuestion:
      'The research team has published a report, ______ (reveal) a surprising link between sleep quality and memory retention.',
    errorCause:
      '误填了谓语形式 reveals。未识别逗号前后缺少并列连词（如 and），不能出现两个独立谓语动词，此处需用现在分词作结果状语。',
    knowledgeTags: ['非谓语动词', '现在分词作状语', '句法结构拆解'],
    solutionSteps: [
      '抓主干谓语：主句主语为 The research team，已有完整谓语动词 has published。',
      '看连接词：逗号后没有连词（and/which），因此空格处不能再填谓语动词，必须使用非谓语形式。',
      '判主被动关系：report 与 reveal（揭示）之间为主动关系，且表示自然而然的结果，故填 revealing。',
    ],
    variants: [
      {
        id: 'v-e-1',
        title: '变式题 1（同考点巩固）',
        content:
          'Heavy rain hit the coastal city last night, ______ (cause) severe traffic delays this morning.',
        hint: '主句已有谓语 hit 且无连词，判断 cause 与前文事件的主被动关系。',
        answer: 'causing（现在分词作自然结果状语）。',
      },
      {
        id: 'v-e-2',
        title: '变式题 2（对比辨析：有连词 vs 无连词）',
        content:
          'The scientist wrote a book, which ______ (explain) the theory in simple language for teenagers.',
        hint: '注意逗号后面出现了关系代词 which，引导非限制性定语从句，空格需填从句谓语！',
        answer: 'explains / explained（有 which 引导从句，空格作从句谓语）。',
      },
    ],
    teacherComment:
      '本节样例聚焦非谓语动词与从句结构。建议圈出已有谓语和连接词，对比有无 which 的句子再判断词形；请根据真实课堂观察补充点评。',
    nextStepPlan:
      '1. 完成巩固单 2 道对比变式题并口头说出判断依据；2. 本周每天精读 1 篇外刊短文并勾画非谓语长难句。',
  },
  physics: {
    id: 'physics',
    label: '初二物理 · 浮力与阿基米德原理综合',
    subject: '物理',
    originalQuestion:
      '一个重为 $6\\,\\mathrm{N}$、体积为 $8\\times10^{-4}\\,\\mathrm{m^3}$ 的实心物块，轻轻放入盛满水的足够大容器中，静止后物块受到的浮力是多少？（$g = 10\\,\\mathrm{N/kg}$，$\\rho_{\\text{水}} = 1.0\\times10^3\\,\\mathrm{kg/m^3}$）',
    errorCause:
      '直接将物体体积代入 $F_{\\text{浮}} = \\rho_{\\text{水}} g V_{\\text{排}}$，得出 $8\\,\\mathrm{N}$，忽略了浮沉状态（$8\\,\\mathrm{N} > 6\\,\\mathrm{N}$，物块最终漂浮，不会完全浸没）。',
    knowledgeTags: ['物体浮沉条件', '阿基米德原理', '漂浮受力平衡'],
    solutionSteps: [
      '假设完全浸没求最大浮力：$F_{\\text{浸}} = \\rho_{\\text{水}} g V_{\\text{物}} = 1.0\\times10^3 \\times 10 \\times 8\\times10^{-4} = 8\\,\\mathrm{N}$。',
      '比较 $F_{\\text{浸}}$ 与物重 $G$：因为 $F_{\\text{浸}} = 8\\,\\mathrm{N} > G = 6\\,\\mathrm{N}$，松手后物块会上浮，最终处于漂浮状态。',
      '根据漂浮条件求实际浮力：漂浮时二力平衡，$F_{\\text{浮}} = G = 6\\,\\mathrm{N}$。',
    ],
    variants: [
      {
        id: 'v-p-1',
        title: '变式题 1（同考点巩固）',
        content:
          '将质量为 $400\\,\\mathrm{g}$、体积为 $500\\,\\mathrm{cm^3}$ 的物体放入足量水中，静止时物体处于什么状态？受到的浮力多大？（$g = 10\\,\\mathrm{N/kg}$）',
        hint: '先统一国际单位（$0.4\\,\\mathrm{kg}$，$5\\times10^{-4}\\,\\mathrm{m^3}$），算出假设浸没时的浮力再与重力比较。',
        answer: '$G = 4\\,\\mathrm{N}$，假设浸没 $F_{\\text{浸}} = 5\\,\\mathrm{N} > 4\\,\\mathrm{N}$，故最终漂浮，实际浮力 $F_{\\text{浮}} = 4\\,\\mathrm{N}$。',
      },
      {
        id: 'v-p-2',
        title: '变式题 2（对比：沉底情形）',
        content:
          '把一个重 $5\\,\\mathrm{N}$、体积为 $3\\times10^{-4}\\,\\mathrm{m^3}$ 的金属块浸没在水中松手，静止后它受到的浮力是多少？容器底对它的支持力是多少？',
        hint: '算出完全浸没浮力 $F_{\\text{浸}}$ 后与重力 $G$ 比较，若 $F_{\\text{浸}} < G$ 则沉底。',
        answer: '$F_{\\text{浸}} = 3\\,\\mathrm{N} < 5\\,\\mathrm{N}$，物块沉底；静止时浮力为 $3\\,\\mathrm{N}$，支持力 $N = G - F_{\\text{浮}} = 2\\,\\mathrm{N}$。',
      },
    ],
    teacherComment:
      '本节样例聚焦浮力与物体浮沉。建议按“假设浸没求浮力—比较重力判状态—求实际浮力”的顺序分析；课堂表现请由老师据实填写。',
    nextStepPlan:
      '1. 完成巩固单两道一漂一沉的对比题，强化“先判状态”的肌肉记忆；2. 周末复习压强公式综合应用。',
  },
  chemistry: {
    id: 'chemistry', label: '初三化学 · 化学方程式与质量守恒', subject: '化学',
    originalQuestion: '氢气在氧气中燃烧生成水。请配平化学方程式 H₂ + O₂ → H₂O，并计算 4 g 氢气完全燃烧需要多少克氧气。（相对原子质量：H=1，O=16）',
    errorCause: '将化学式的下标改动来配平，混淆了物质组成与反应系数；计算质量比时漏乘化学计量数。',
    knowledgeTags: ['质量守恒定律', '化学方程式配平', '反应物质量比'],
    solutionSteps: ['保持化学式不变，只调整系数：2H₂ + O₂ → 2H₂O（点燃）。', '相对分子质量分别为 2、32、18，对应质量比为 4∶32∶36。', '4 g 氢气完全燃烧需要 32 g 氧气，生成 36 g 水，符合质量守恒。'],
    variants: [
      { id: 'v-c-1', title: '变式题 1（质量比巩固）', content: '2 g 氢气完全燃烧需要多少克氧气？生成多少克水？', hint: '使用质量比 4∶32∶36。', answer: '需要 16 g 氧气，生成 18 g 水。' },
      { id: 'v-c-2', title: '变式题 2（剩余反应物）', content: '4 g 氢气与 40 g 氧气充分反应，生成多少克水？哪种气体剩余多少克？', hint: '先判断氢气完全反应需要的氧气质量。', answer: '生成 36 g 水，氧气剩余 8 g。' },
    ],
    teacherComment: '本节样例聚焦方程式配平和质量比。建议先逐项核对原子数，再计算各物质的质量关系；请根据实际课堂表现补充点评。',
    nextStepPlan: '1. 独立完成两道质量比练习；2. 口述系数与化学式下标的区别。',
  },
  chinese: {
    id: 'chinese', label: '初中语文 · 记叙文修辞赏析', subject: '语文',
    originalQuestion: '阅读句子“雨后的荷叶托着晶莹的水珠，像一只只盛满星光的碧玉盘”，从修辞手法的角度赏析表达效果。',
    errorCause: '只写“运用了比喻，生动形象”，没有指出本体、喻体，也没有结合语境说明景物特点和情感。',
    knowledgeTags: ['比喻修辞', '景物描写', '赏析与文本依据'],
    solutionSteps: ['辨认修辞：将托着水珠的荷叶比作盛满星光的碧玉盘。', '结合特点：碧玉盘突出荷叶的青翠与圆润，星光突出水珠的晶莹明亮。', '概括效果：生动描绘雨后荷塘清新明丽的景象，表达对自然美景的喜爱。'],
    variants: [
      { id: 'v-z-1', title: '变式题 1（比喻赏析）', content: '赏析“弯弯的小河像一条银色的丝带，绕过静静的村庄”。', hint: '写清本体、喻体及形态特点。', answer: '把小河比作银色丝带，突出河流的蜿蜒与明亮，描绘村庄宁静优美的景象。' },
      { id: 'v-z-2', title: '变式题 2（修辞辨析）', content: '“春风轻轻唤醒沉睡的柳树”运用了什么修辞？有什么效果？', hint: '“唤醒”“沉睡”赋予景物怎样的行为？', answer: '运用拟人，赋予春风和柳树人的动作与状态，生动表现春回大地的生机。' },
    ],
    teacherComment: '本节样例练习从文字中寻找赏析依据。建议按“修辞—具体特点—表达效果”组织答案，避免只用套话；请结合真实课堂观察编辑。',
    nextStepPlan: '1. 完成两道赏析题并圈出文本依据；2. 从课文中找一句比喻句进行同样分析。',
  },

};

export function createInitialReport(student: Student): FeedbackReport {
  const preset = getSubjectPreset(student.subject);
  return {
    id: `rep-${crypto.randomUUID()}`,
    studentId: student.id,
    date: new Date().toLocaleDateString('sv-SE'),
    subject: student.subject,
    lessonDeducted: 0,
    isDraft: true,
    originalQuestion: preset.originalQuestion,
    errorCause: preset.errorCause,
    knowledgeTags: [...preset.knowledgeTags],
    solutionSteps: [...preset.solutionSteps],
    variants: preset.variants.map((v) => ({ ...v })),
    performance: {
      focus: 5,
      standard: 4,
      interaction: 5,
      homework: 4,
    },
    teacherComment: preset.teacherComment.replace(/子轩|语桐|明远/, student.name.slice(-2)),
    nextStepPlan: preset.nextStepPlan,
  };
}

/** One explicit mapping for initial drafts, subject switching and local examples. */
export function getSubjectPreset(subject: SubjectType): DemoPreset {
  const keys: Record<SubjectType, string> = { 数学: 'math', 英语: 'english', 物理: 'physics', 化学: 'chemistry', 语文: 'chinese' };
  return DEMO_PRESETS[keys[subject]];
}

/** Custom input always wins over a sample, even while editing a draft. */
export function switchReportSubject(report: FeedbackReport, subject: SubjectType, question: string, image?: string): FeedbackReport {
  const isPreset = Object.values(DEMO_PRESETS).some((preset) => preset.originalQuestion === question);
  const usePreset = !image && (isPreset || question === '');
  const draft = { ...report, subject, isDraft: true, lessonDeducted: 0, mistakes: undefined, classId: undefined,
    studentSnapshot: undefined, studioSnapshot: undefined, mastery_status: undefined };
  if (usePreset) {
    const { id: _id, label: _label, ...preset } = getSubjectPreset(subject);
    return { ...draft, ...preset, knowledgeTags: [...preset.knowledgeTags], solutionSteps: [...preset.solutionSteps],
      variants: preset.variants.map((variant) => ({ ...variant })), mistakeImage: undefined, teacherVoiceNote: undefined,
      subjectInputPreserved: undefined };
  }
  return { ...draft, subjectInputPreserved: true, originalQuestion: question, mistakeImage: image, errorCause: '', knowledgeTags: [],
    solutionSteps: [], variants: [], teacherComment: '', nextStepPlan: '' };
}
