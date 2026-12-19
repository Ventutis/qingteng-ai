import { storageRepository, type StorageRepository } from './storageRepository';
import { parseWorkspace, WorkspaceData } from '../data/storage';

export interface SyncStatus {
  state: 'local' | 'syncing' | 'synced';
  updatedAt?: string;
  error?: string;
}

// Also remove the key on the client: it never needs to leave this browser.
function serialize(workspace: WorkspaceData) {
  return JSON.stringify(workspace, (key, value) => key === 'apiKey' ? undefined : value);
}

export function createWorkspaceSync({
  code, getWorkspace, restore, onStatus, debounceMs = 1200, replaceCloud = false, repository = storageRepository,
}: {
  repository?: StorageRepository;
  code: string;
  getWorkspace: () => WorkspaceData;
  restore: (workspace: WorkspaceData) => void;
  onStatus: (status: SyncStatus) => void;
  debounceMs?: number;
  /** Only for a user-confirmed backup replacement. */
  replaceCloud?: boolean;
}) {
  let disposed = false;
  let initialized = replaceCloud;
  let busy = false;
  let pending = false;
  let saved: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let request: AbortController | undefined;

  async function exchange(method: 'GET' | 'PUT', workspace?: string) {
    request = new AbortController();
    try {
      const credentials = { code, signal: request.signal };
      return method === 'GET' ? await repository.pullFromCloud(credentials)
        : await repository.syncToCloud(parseWorkspace(workspace!), credentials);
    } finally { request = undefined; }
  }

  async function sync(manual = false) {
    if (disposed) return;
    if (busy) { pending = true; return; }
    clearTimeout(timer);
    busy = true;
    onStatus({ state: 'syncing' });
    try {
      // Always read before the first write. A failed/invalid read cannot overwrite cloud data.
      if (!initialized || (manual && serialize(getWorkspace()) === saved)) {
        const before = serialize(getWorkspace());
        const result = await exchange('GET');
        if (disposed) return;
        if (result.workspace !== null) {
          const cloud = parseWorkspace(JSON.stringify(result.workspace));
          if (serialize(getWorkspace()) !== before) {
            throw new Error('读取云端时有本地修改，已保留本地内容；请点击重试');
          }
          if (repository.resolveConflict(getWorkspace(), cloud) === getWorkspace()) {
            initialized = true;
          } else {
            const local = getWorkspace().settings;
            cloud.settings = {
              ...cloud.settings,
              activationCode: local.activationCode,
              apiKey: local.apiKey,
              planName: local.planName,
              aiCreditsLeft: local.aiCreditsLeft,
              hideWatermark: local.hideWatermark,
            };
            saved = serialize(cloud);
            initialized = true;
            restore(cloud);
            onStatus({ state: 'synced', updatedAt: result.updatedAt ?? undefined });
            return;
          }
        }
        initialized = true;
      }

      const snapshot = serialize(getWorkspace());
      const result = await exchange('PUT', snapshot);
      if (disposed) return;
      saved = snapshot;
      if (serialize(getWorkspace()) === saved) {
        onStatus({ state: 'synced', updatedAt: result.updatedAt ?? undefined });
      } else {
        pending = true;
      }
    } catch (error) {
      if (!disposed) onStatus({
        state: 'local',
        error: error instanceof Error ? error.message : '云同步失败，请点击重试',
      });
    } finally {
      busy = false;
      if (!disposed && pending) {
        pending = false;
        changed();
      }
    }
  }

  function changed() {
    if (disposed || serialize(getWorkspace()) === saved) return;
    clearTimeout(timer);
    // A read is still required after a failed bootstrap; only an explicit retry may restore it.
    if (!initialized) return;
    onStatus({ state: 'syncing' });
    timer = setTimeout(() => { void sync(); }, debounceMs);
  }

  return {
    start: () => sync(),
    syncNow: () => sync(true),
    changed,
    dispose() {
      disposed = true;
      clearTimeout(timer);
      request?.abort();
    },
  };
}
