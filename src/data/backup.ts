import { DEFAULT_SETTINGS, parseWorkspace, type WorkspaceData } from './storage';
import type { StudioSettings } from '../types';

/** Portable teaching data, without transferable API credentials or paid entitlements. */
export function serializeBackup(data: WorkspaceData): string {
  return JSON.stringify({ ...data, settings: {
    ...data.settings, apiKey: '', activationCode: '',
    planName: DEFAULT_SETTINGS.planName, hideWatermark: false, aiCreditsLeft: DEFAULT_SETTINGS.aiCreditsLeft,
  } }, null, 2);
}

export function restoreBackup(raw: string, current: StudioSettings): WorkspaceData {
  const restored = parseWorkspace(raw);
  restored.settings = { ...restored.settings, apiKey: current.apiKey, activationCode: current.activationCode,
    planName: current.planName, hideWatermark: current.hideWatermark, aiCreditsLeft: current.aiCreditsLeft,
    apiBaseUrl: current.apiBaseUrl, apiModel: current.apiModel };
  return restored;
}

/** Counts saved feedback records; each record carries its full original/multi-mistake assets. */
export function backupAssetSummary(data: WorkspaceData): string {
  const count = Object.values(data.reportsByStudent).flat().filter((report) => !report.isDraft).length;
  return `${data.classGroups?.length ?? 0} 个班级 · ${data.students.length} 名学生 · ${count} 份历史反馈与错题`;
}
