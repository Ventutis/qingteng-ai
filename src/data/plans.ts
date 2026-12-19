import type { StudioSettings } from '../types';
/** Stored plan names and activation-code entitlements remain unchanged. */
export const STUDENT_LIMITS: Record<StudioSettings['planName'], number> = {
  '免费体验版': 3, '个体老师版': 50, '工作室版': 200,
};
export const PLAN_LABELS: Record<StudioSettings['planName'], string> = {
  '免费体验版': '免费体验版', '个体老师版': '个人小班版', '工作室版': '小型机构工作室版',
};
export const getStudentLimit = (plan: StudioSettings['planName']) => STUDENT_LIMITS[plan];
export const getStudentLimitLabel = (plan: StudioSettings['planName']) => plan === '工作室版' ? '100+' : String(getStudentLimit(plan));
