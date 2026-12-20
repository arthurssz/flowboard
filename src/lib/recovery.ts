import type { StorageLike } from './syncQueue.ts';

export const DEMO_STORAGE_KEY = 'flowboard.boards.v1';
export const DEMO_BACKUP_KEY = 'flowboard.boards.corrupt-backup.v1';
export const SYNC_BACKUP_KEY = 'flowboard.syncQueue.corrupt-backup.v1';

export interface RecoveryItem {
  id: string;
  title: string;
  source: 'demo' | 'cloud' | 'sync-queue' | 'app';
  raw: unknown;
  errors: string[];
}

export interface SyncState {
  status: 'idle' | 'pending' | 'saving' | 'error' | 'conflict' | 'offline';
  pendingCount: number;
  lastError: string | null;
  lastSyncedAt: string | null;
}

export const IDLE_SYNC_STATE: SyncState = {
  status: 'idle',
  pendingCount: 0,
  lastError: null,
  lastSyncedAt: null,
};

/**
 * Preserva o bruto corrompido uma única vez. Nunca sobrescreve um backup
 * anterior: o primeiro bruto é a melhor evidência de recuperação.
 */
export function preserveCorruptRaw(
  storage: StorageLike,
  backupKey: string,
  raw: string,
): boolean {
  try {
    if (storage.getItem(backupKey) === null) {
      storage.setItem(backupKey, raw);
    }
    return true;
  } catch {
    return false;
  }
}

export function recoveryExportPayload(input: {
  exportedAt?: string;
  items: RecoveryItem[];
  localStorageSnapshot?: Record<string, string | null>;
}): string {
  return JSON.stringify(
    {
      app: 'FlowBoard',
      kind: 'recovery-export',
      version: 1,
      exportedAt: input.exportedAt ?? new Date().toISOString(),
      items: input.items,
      localStorage: input.localStorageSnapshot ?? {},
    },
    null,
    2,
  );
}

export function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function downloadRecoveryExport(items: RecoveryItem[]): void {
  let snapshot: Record<string, string | null> = {};
  try {
    snapshot = {
      [DEMO_STORAGE_KEY]: localStorage.getItem(DEMO_STORAGE_KEY),
      [DEMO_BACKUP_KEY]: localStorage.getItem(DEMO_BACKUP_KEY),
      'flowboard.syncQueue.v1': localStorage.getItem('flowboard.syncQueue.v1'),
      [SYNC_BACKUP_KEY]: localStorage.getItem(SYNC_BACKUP_KEY),
    };
  } catch {
    snapshot = {};
  }
  downloadTextFile(
    `flowboard-recuperacao-${new Date().toISOString().slice(0, 10)}.json`,
    recoveryExportPayload({ items, localStorageSnapshot: snapshot }),
  );
}
