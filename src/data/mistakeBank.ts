import type { ClassGroup, FeedbackReport, MistakeItem, Student, SubjectType } from '../types';
import { getReportMistakes, UNASSIGNED_CLASS_ID } from './classBatch';

export interface MistakeAsset extends MistakeItem {
  subject: SubjectType;
  grades: string[];
  studentIds: string[];
  errorStudentCount: number;
  classIds: string[];
  latestDate: string;
}

/** Preserve mathematical operators, letter case and word boundaries: x and X need not be equal. */
export function normalizeQuestion(question: string): string {
  return question.normalize('NFC').replace(/[！-～]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xFEE0)).replace(/\r\n?/g, '\n').replace(/\s+/g, ' ').trim()
    .replace(/\s*([=+<>^_−\-，。,:：；;（）()])\s*/g, '$1');
}

function assetId(key: string): string {
  let hash = 14695981039346656037n;
  for (let i = 0; i < key.length; i++) hash = BigInt.asUintN(64, (hash ^ BigInt(key.charCodeAt(i))) * 1099511628211n);
  return `asset-${hash.toString(16)}`;
}

export function buildMistakeBank(reportsByStudent: Record<string, FeedbackReport[]>, students: Student[], groups: ClassGroup[] = []): MistakeAsset[] {
  const assets = new Map<string, MistakeAsset>();
  const add = (items: string[], values: string[]) => [...new Set([...items, ...values].filter(Boolean))];
  for (const student of students) {
    const memberships = groups.filter((group) => group.studentIds.includes(student.id)).map((group) => group.id);
    for (const report of reportsByStudent[student.id] ?? []) {
      if (report.isDraft || report.studentId !== student.id) continue;
      for (const mistake of getReportMistakes(report)) {
        const normalized = normalizeQuestion(mistake.originalQuestion);
        if (!normalized && !mistake.mistakeImage) continue;
        // Image-only questions deduplicate by their actual image, never by an empty question.
        const key = JSON.stringify([report.subject, normalized ? 'text' : 'image', normalized || mistake.mistakeImage]);
        const classIds = add(memberships, report.classId ? [report.classId] : []);
        if (!classIds.length) classIds.push(UNASSIGNED_CLASS_ID);
        const grade = report.studentSnapshot?.grade || student.grade;
        const previous = assets.get(key);
        if (!previous) {
          assets.set(key, { ...structuredClone(mistake), id: assetId(key), subject: report.subject,
            knowledgeTags: add([], mistake.knowledgeTags),
            variants: structuredClone(mistake.variants.filter((variant, index, variants) =>
              variants.findIndex((item) => normalizeQuestion(item.content) === normalizeQuestion(variant.content)) === index)),
            grades: [grade], studentIds: [student.id], errorStudentCount: 1, classIds, latestDate: report.date });
          continue;
        }
        previous.studentIds = add(previous.studentIds, [student.id]);
        previous.errorStudentCount = previous.studentIds.length;
        previous.grades = add(previous.grades, [grade]);
        previous.classIds = add(previous.classIds, classIds);
        previous.knowledgeTags = add(previous.knowledgeTags, mistake.knowledgeTags);
        for (const variant of mistake.variants) {
          if (!previous.variants.some((item) => normalizeQuestion(item.content) === normalizeQuestion(variant.content))) previous.variants.push({ ...variant });
        }
        if (!previous.mistakeImage && mistake.mistakeImage) previous.mistakeImage = mistake.mistakeImage;
        if (report.date > previous.latestDate) {
          previous.latestDate = report.date;
          previous.originalQuestion = mistake.originalQuestion;
          if (mistake.errorCause.trim()) previous.errorCause = mistake.errorCause;
          if (mistake.solutionSteps.length) previous.solutionSteps = [...mistake.solutionSteps];
        }
      }
    }
  }
  return [...assets.values()].sort((a, b) => b.errorStudentCount - a.errorStudentCount || b.latestDate.localeCompare(a.latestDate) || a.id.localeCompare(b.id));
}

export interface MistakeBankFilter { subject?: string; grade?: string; classId?: string; studentId?: string; knowledgeTag?: string; search?: string }
export function filterMistakeBank(assets: MistakeAsset[], filter: MistakeBankFilter): MistakeAsset[] {
  const search = normalizeQuestion(filter.search ?? '').toLocaleLowerCase();
  return assets.filter((asset) => (!filter.subject || asset.subject === filter.subject) &&
    (!filter.grade || asset.grades.includes(filter.grade)) && (!filter.classId || asset.classIds.includes(filter.classId)) &&
    (!filter.studentId || asset.studentIds.includes(filter.studentId)) && (!filter.knowledgeTag || asset.knowledgeTags.includes(filter.knowledgeTag)) &&
    (!search || normalizeQuestion([asset.originalQuestion, asset.errorCause, ...asset.knowledgeTags].join(' ')).toLocaleLowerCase().includes(search)));
}
