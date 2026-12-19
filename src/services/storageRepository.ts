import { createWorkspace, loadWorkspace, parseWorkspace, saveWorkspace, STORAGE_KEY, type WorkspaceData } from '../data/storage';
import { restoreBackup, serializeBackup } from '../data/backup';
import type { StudioSettings } from '../types';

export const LAST_BACKUP_KEY = 'qingteng-ai:last-full-backup:v1';
export const LAST_BACKUP_REPORTS_KEY = 'qingteng-ai:last-full-backup-reports:v1';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const formalReportIds = (workspace: WorkspaceData) => [...new Set(Object.values(workspace.reportsByStudent)
  .flat().filter((report) => !report.isDraft).map((report) => report.id))];
export interface CloudCredentials { code: string; signal?: AbortSignal }
export interface CloudSnapshot { workspace: WorkspaceData | null; updatedAt: string | null }
export interface CloudStorageAdapter {
  push(workspace: WorkspaceData, credentials: CloudCredentials): Promise<CloudSnapshot>;
  pull(credentials: CloudCredentials): Promise<CloudSnapshot>;
}
export interface StorageRepository {
  loadLocal(): { data: WorkspaceData; error: string | null };
  saveLocal(workspace: WorkspaceData, options?: { preserveTimestamp?: boolean }): { data: WorkspaceData; error: string | null };
  exportBackupPackage(workspace: WorkspaceData): string;
  importBackupPackage(rawJson: string, currentSettings?: StudioSettings): WorkspaceData;
  recordBackupTimestamp(workspace?: WorkspaceData): boolean;
  /** Local-only reminder count; activated workspaces return 0. Legacy reports without isDraft are formal. */
  getUnbackedReportCount(workspace: WorkspaceData): number;
  shouldRemindBackup(workspace: WorkspaceData, now?: Date): boolean;
  syncToCloud(workspace: WorkspaceData, credentials: CloudCredentials): Promise<CloudSnapshot>;
  pullFromCloud(credentials: CloudCredentials): Promise<CloudSnapshot>;
  resolveConflict(localData: WorkspaceData, remoteData: WorkspaceData): WorkspaceData;
}

async function exchange(method: 'GET' | 'PUT', credentials: CloudCredentials, workspace?: WorkspaceData): Promise<CloudSnapshot> {
  if (!credentials.code.trim()) throw new Error('请先配置激活码');
  const controller = new AbortController();
  const abort = () => controller.abort();
  credentials.signal?.addEventListener('abort', abort, { once: true });
  if (credentials.signal?.aborted) abort();
  const timeout = setTimeout(abort, 15000);
  try {
    const response = await fetch('/api/workspace', {
      method, headers: { 'Content-Type': 'application/json', 'X-Activation-Code': credentials.code },
      body: workspace === undefined ? undefined : JSON.stringify({ workspace }, (key, value) => key === 'apiKey' ? undefined : value),
      signal: controller.signal, cache: 'no-store',
    });
    const result = await response.json();
    if (!response.ok || result?.ok !== true) throw new Error(result?.error || '云同步失败，请点击重试');
    if (result.updatedAt !== null && (typeof result.updatedAt !== 'string' || !Number.isFinite(Date.parse(result.updatedAt)))) {
      throw new Error('云端响应无效，请点击重试');
    }
    if (method === 'PUT' && result.updatedAt === null) throw new Error('云端保存未确认');
    return { workspace: method === 'GET' && result.workspace !== null ? parseWorkspace(JSON.stringify(result.workspace)) : null,
      updatedAt: result.updatedAt };
  } finally {
    clearTimeout(timeout);
    credentials.signal?.removeEventListener('abort', abort);
  }
}
const httpCloud: CloudStorageAdapter = {
  push: (workspace, credentials) => exchange('PUT', credentials, workspace),
  pull: (credentials) => exchange('GET', credentials),
};

/** Equal timestamps prefer local. Untimestamped v1 pairs retain the legacy cloud-first behavior. */
export function resolveConflict(localData: WorkspaceData, remoteData: WorkspaceData): WorkspaceData {
  const local = Date.parse(localData.updatedAt ?? ''), remote = Date.parse(remoteData.updatedAt ?? '');
  if (!Number.isFinite(local)) return remoteData;
  if (!Number.isFinite(remote)) return localData;
  return local >= remote ? localData : remoteData;
}

/** Adapters are injectable; constructing the repository never accesses browser globals. */
export function createStorageRepository({ storage, cloud = httpCloud, now = () => new Date() }: {
  storage?: Pick<Storage, 'getItem' | 'setItem'>; cloud?: CloudStorageAdapter; now?: () => Date;
} = {}): StorageRepository {
  const local = () => storage ?? globalThis.localStorage;
  const repository: StorageRepository = {
    loadLocal() {
      if (!storage) return loadWorkspace();
      try { const raw = local().getItem(STORAGE_KEY); return { data: raw === null ? createWorkspace() : parseWorkspace(raw), error: null }; }
      catch { return { data: createWorkspace(), error: '无法读取本地数据，原存档未覆盖。请检查浏览器存储后重新加载。' }; }
    },
    saveLocal(workspace, options) {
      const data = { ...workspace, updatedAt: options?.preserveTimestamp ? workspace.updatedAt : now().toISOString() };
      if (!storage) return { data, error: saveWorkspace(data) };
      try { local().setItem(STORAGE_KEY, JSON.stringify(data)); return { data, error: null }; }
      catch { return { data, error: '本地保存失败（存储空间不足或被禁用）。本次修改尚未保存，请勿关闭或刷新页面。' }; }
    },
    exportBackupPackage: (workspace) => serializeBackup({ ...workspace, updatedAt: workspace.updatedAt ?? now().toISOString() }),
    importBackupPackage: (raw, settings) => restoreBackup(raw, settings ?? repository.loadLocal().data.settings),
    recordBackupTimestamp(workspace) {
      try {
        local().setItem(LAST_BACKUP_KEY, now().toISOString());
        if (workspace) local().setItem(LAST_BACKUP_REPORTS_KEY, JSON.stringify(formalReportIds(workspace)));
        return true;
      } catch { return false; }
    },
    getUnbackedReportCount(workspace) {
      if (workspace.settings.activationCode) return 0;
      let backedUp = new Set<string>();
      try {
        const ids: unknown = JSON.parse(local().getItem(LAST_BACKUP_REPORTS_KEY) ?? '[]');
        if (Array.isArray(ids) && ids.every((id) => typeof id === 'string')) backedUp = new Set(ids);
      } catch { /* Missing, damaged or inaccessible metadata cannot confirm a backup. */ }
      return formalReportIds(workspace).filter((id) => !backedUp.has(id)).length;
    },
    shouldRemindBackup(workspace, date = now()) {
      if (workspace.settings.activationCode || !Object.values(workspace.reportsByStudent).some((reports) => reports.some((report) => !report.isDraft))) return false;
      if (repository.getUnbackedReportCount(workspace) >= 5) return true;
      try {
        const last = Date.parse(local().getItem(LAST_BACKUP_KEY) ?? '');
        return !Number.isFinite(last) || last > date.getTime() || date.getTime() - last >= WEEK_MS;
      } catch { return true; }
    },
    syncToCloud: (workspace, credentials) => cloud.push(workspace, credentials),
    pullFromCloud: (credentials) => cloud.pull(credentials),
    resolveConflict,
  };
  return repository;
}
export const storageRepository = createStorageRepository();
