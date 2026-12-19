import type { Student } from '../types';

export type EnglishLevel = '中考' | '高考';
export type DictationMode = '看中文写英文' | '看英文写中文' | '中英混合';
export interface VocabularyWord { word: string; meaning: string }
export interface VocabularyPack { id: string; name: string; words: VocabularyWord[] }
export interface EssayPreset { id: string; name: string; level: EnglishLevel; topic: string; essayText: string }
export interface EssayEvaluation {
  totalScore: number;
  maxScore: 15 | 25;
  dimensionScores: { content: number; grammar: number; expression: number };
  corrections: { original: string; corrected: string; reason: string }[];
  upgrades: { basic: string; advanced: string; note: string }[];
  polishedEssay: string;
  parentComment: string;
}
export const DICTATION_MODES: readonly DictationMode[] = ['看中文写英文', '看英文写中文', '中英混合'];
export const DIMENSION_LIMITS = {
  中考: { content: 6, grammar: 5, expression: 4 },
  高考: { content: 10, grammar: 8, expression: 7 },
} as const;

/** Ignore malformed lines; keep the first definition of a case-insensitive duplicate. */
export function parseCustomWordList(text: string): VocabularyWord[] {
  const seen = new Set<string>();
  return text.split(/\r?\n/).flatMap((line) => {
    const clean = line.trim().replace(/^\d+[.)、]\s*/, '');
    const match = clean.match(/^(.+?)\s+[-–—]\s*(.+)$/)
      ?? clean.match(/^([A-Za-z][A-Za-z'’ -]*?)\s+([^A-Za-z\s].*)$/);
    if (!match) return [];
    const word = match[1].trim().replace(/\s+/g, ' ');
    const meaning = match[2].trim();
    if (!/^[A-Za-z]+(?:['’ -][A-Za-z]+)*$/.test(word) || !meaning || /^[-–—]+$/.test(meaning)) return [];
    const key = word.toLowerCase();
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ word, meaning }];
  });
}

export const VOCABULARY_PACKS: VocabularyPack[] = [
  { id: 'zhongkao-core', name: '中考高频核心20词', words: parseCustomWordList(`environment - 环境
protect - 保护
pollution - 污染
recycle - 回收利用
experience - 经历；经验
improve - 改善；提高
practice - 练习
suggestion - 建议
important - 重要的
necessary - 必要的
healthy - 健康的
habit - 习惯
communicate - 交流；沟通
volunteer - 志愿者；自愿做
responsibility - 责任
encourage - 鼓励
confidence - 信心
success - 成功
opportunity - 机会
achieve - 实现；达到`) },
  { id: 'gaokao-narrative', name: '高考读后续写情绪动作20词', words: parseCustomWordList(`relieved - 如释重负的
grateful - 感激的
anxious - 焦虑的
delighted - 高兴的
astonished - 十分惊讶的
frustrated - 沮丧的
desperate - 绝望的
hesitate - 犹豫
tremble - 颤抖
whisper - 低声说
murmur - 低语
glance - 瞥一眼
stare - 凝视
stumble - 绊脚；跌跌撞撞地走
rush - 冲；奔
embrace - 拥抱
sob - 啜泣
beam - 笑容满面
clench - 握紧；咬紧
courage - 勇气`) },
];

export const ESSAY_PRESETS: EssayPreset[] = [
  { id: 'environment', name: '中考 · 环保倡议', level: '中考', topic: 'How to protect our environment', essayText: `Protecting the environment is very important. As students, we can do many things in our daily life. First, we should saving water and turn off the lights when we leave a room. Second, we can go to school by bike instead of by car. It is good for our health and the environment. Last weekend, my classmates and I pick up rubbish in the park. Although we were tired, we felt very happy. I think everyone should takes action. If we work together, our city will become more beautiful.` },
  { id: 'school-life', name: '中考 · 校园生活', level: '中考', topic: 'My meaningful school life', essayText: `My school life is busy but interesting. I enjoy read books in the library after class. My favorite subject is English because our teacher always encourages us to speak. At first, I was afraid of making mistakes. My friend help me practice every day, and now I am more confident. Last Friday, we held a sports meeting. I joined the running race and my classmates cheered for me. I was very happy. We also learn to help each other in group work. I think these experiences are very important. I hope to make more progress next term.` },
  { id: 'advice-letter', name: '高考 · 英文建议信', level: '高考', topic: 'A letter of advice on adapting to a new school', essayText: `Dear Tom,
I am sorry to hear that you have trouble adapting to your new school. I am writing to give you some advices. Here are a few things you can try.
First, you should to talk with your classmates and join a club that interests you. This can help you make friends who share your hobbies. Second, it is a good idea to make a study plan. You can set a small goal each day instead of worrying about everything at once. Besides, ask your teachers for help when you meet difficulties. They are willing to listen and support you.
I think it is very important to stay positive. I hope my suggestions will be helpful, and I look forward to hear from you soon.
Yours,
Li Hua` },
];

const GRAMMAR_RULES = [
  { pattern: /\bshould to\b/gi, replacement: 'should', reason: '情态动词 should 后接动词原形，不加 to。' },
  { pattern: /\bshould saving\b/gi, replacement: 'should save', reason: '情态动词后用原形 save。' },
  { pattern: /\bshould takes\b/gi, replacement: 'should take', reason: '情态动词后的动词不加第三人称单数词尾。' },
  { pattern: /\benjoy read\b/gi, replacement: 'enjoy reading', reason: 'enjoy 后接动名词 reading。' },
  { pattern: /\bmy friend help\b/gi, replacement: 'my friend helps', reason: '此处描述日常帮助，单数主语 my friend 对应 helps。' },
  { pattern: /\bsome advices\b/gi, replacement: 'some advice', reason: 'advice 是不可数名词，不加复数词尾。' },
  { pattern: /\blook forward to hear\b/gi, replacement: 'look forward to hearing', reason: 'look forward to 中 to 是介词，后接动名词。' },
  { pattern: /\bI am agree\b/g, replacement: 'I agree', reason: 'agree 本身是动词，前面不加 am。' },
];
const EXPRESSION_RULES = [
  { pattern: /\bvery important\b(?=\s*(?:[.!?,;:]|$)|\s+(?:to|for|that|in|because)\b)/gi, advanced: 'of great importance', note: '用 of + 名词结构表达“很重要”，适合正式议论。' },
  { pattern: /\bvery happy\b/gi, advanced: 'delighted', note: '用更具体的情绪词表达喜悦。' },
  { pattern: /\bI think(?: that)?(?=\s+(?:I|you|he|she|it|we|they|everyone|students|people|the|our|this|these)\b)/g, advanced: 'In my opinion,', note: '用观点引导语让论述层次更清晰。' },
  { pattern: /\bmake more progress\b/gi, advanced: 'make further progress', note: '用 further 表达“进一步”，搭配更自然。' },
];
const matchCase = (source: string, target: string) => /^[A-Z]/.test(source) ? target[0].toUpperCase() + target.slice(1) : target;

/** Deterministic teaching demo, not an official exam rubric or a semantic AI evaluator.
 * Only matched rules change the submitted text; unrecognized sentences remain intact.
 */
export function evaluateEssayLocal(student: Pick<Student, 'name'>, level: EnglishLevel, topic: string, essayText: string): EssayEvaluation {
  const maxScore = level === '中考' ? 15 : 25;
  const limits = DIMENSION_LIMITS[level];
  const words = essayText.match(/\b[A-Za-z]+(?:'[A-Za-z]+)?\b/g) ?? [];
  const empty: EssayEvaluation = { totalScore: 0, maxScore, dimensionScores: { content: 0, grammar: 0, expression: 0 }, corrections: [], upgrades: [], polishedEssay: '', parentComment: `${student.name}家长您好，本次尚无可评阅的英文作文。可以先请孩子用三句话写下自己的想法，我们再一起完善。` };
  if (!words.length) return empty;
  const corrections: EssayEvaluation['corrections'] = [];
  let errorCount = 0;
  // Keep paragraph breaks and only replace individual sentence spans.
  let polishedEssay = essayText.trim().replace(/[^.!?\n]+[.!?]*/g, (span) => {
    const original = span.trim();
    if (!original) return span;
    let corrected = original;
    const reasons: string[] = [];
    for (const rule of GRAMMAR_RULES) {
      corrected = corrected.replace(rule.pattern, (match) => {
        errorCount++;
        if (!reasons.includes(rule.reason)) reasons.push(rule.reason);
        return matchCase(match, rule.replacement);
      });
    }
    if (/\blast weekend\b/i.test(original) && /\bpick up\b/i.test(corrected)) {
      corrected = corrected.replace(/\bpick up\b/gi, (match) => matchCase(match, 'picked up'));
      reasons.push('last weekend 提示过去时间，pick 应用过去式 picked。');
      errorCount++;
    }
    if (corrected !== original) corrections.push({ original, corrected, reason: reasons.join(' ') });
    return span.replace(original, corrected);
  });
  const upgrades: EssayEvaluation['upgrades'] = [];
  for (const rule of EXPRESSION_RULES) {
    polishedEssay = polishedEssay.replace(rule.pattern, (basic) => {
      const advanced = matchCase(basic, rule.advanced);
      if (!upgrades.some((item) => item.basic.toLowerCase() === basic.toLowerCase())) upgrades.push({ basic, advanced, note: rule.note });
      return advanced;
    });
  }
  const targetLength = level === '中考' ? 90 : 120;
  const coverage = Math.min(1, words.length / targetLength);
  const connectors = (essayText.match(/\b(first|second|besides|because|although|however|finally|if|instead)\b/gi) ?? []).length;
  const diversity = new Set(words.map((word) => word.toLowerCase())).size / words.length;
  // Avoid claiming full marks: topic relevance and exam task fulfillment need teacher review.
  const content = Math.min(limits.content - 1, Math.round(limits.content * coverage));
  const grammar = Math.max(0, Math.round(limits.grammar * coverage) - errorCount);
  const expression = Math.min(limits.expression, Math.round(limits.expression * coverage * (0.45 + diversity * 0.35)) + Math.min(1, connectors));
  const totalScore = content + grammar + expression;
  const nextStep = corrections.length ? `先订正这 ${corrections.length} 处句子，再朗读修改稿` : '再核对题目要点，并补充一个具体事例';
  return { totalScore, maxScore, dimensionScores: { content, grammar, expression }, corrections, upgrades, polishedEssay,
    parentComment: `${student.name}家长您好，孩子已完成“${topic.trim() || '英语写作练习'}”的英文表达，愿意动笔就是积累。本次本地演示参考分为 ${totalScore}/${maxScore}，还需老师复核。建议${nextStep}。每天积累一个表达，陪孩子稳稳进步。` };
}

export function createDictationItems(words: readonly VocabularyWord[], mode: DictationMode) {
  return words.map((entry, index) => {
    const writeEnglish = mode === '看中文写英文' || (mode === '中英混合' && index % 2 === 0);
    return { number: index + 1, prompt: writeEnglish ? entry.meaning : entry.word, answer: writeEnglish ? entry.word : entry.meaning, writeEnglish };
  });
}

/** Reserve space for both writing rows and the matching detachable answer key. */
export function paginateDictation(items: ReturnType<typeof createDictationItems>) {
  const pages: typeof items[] = [];
  let page: typeof items = [];
  let weight = 0;
  for (let index = 0; index < items.length; index += 2) {
    const pair = items.slice(index, index + 2);
    const pairWeight = Math.max(...pair.map((item) => Math.max(1, Math.ceil(item.prompt.length / (item.writeEnglish ? 22 : 38))) + Math.max(1, Math.ceil(item.answer.length / (item.writeEnglish ? 38 : 22)))));
    if (page.length && (weight + pairWeight > 20 || page.length >= 20)) { pages.push(page); page = []; weight = 0; }
    page.push(...pair);
    weight += pairWeight;
  }
  if (page.length) pages.push(page);
  return pages;
}
