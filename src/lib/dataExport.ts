import type {
  ActivityEntry,
  Board,
  BoardInvite,
  BoardMember,
  BoardRole,
  PendingEmailInvite,
  Session,
} from '../types';
import { downloadTextFile, type RecoveryItem } from './recovery.ts';
import type { FocusSessionRecord } from './stats.ts';

export interface ExportBoardData {
  board: Board;
  role: BoardRole | null;
  version: number | null;
  members: BoardMember[];
  invites: BoardInvite[];
  activity: ActivityEntry[];
}

export interface FlowBoardDataExport {
  app: 'FlowBoard';
  kind: 'personal-data-export';
  version: 1;
  exportedAt: string;
  mode: 'demo' | 'google';
  profile: { id: string | null; name: string | null; email: string | null };
  boards: ExportBoardData[];
  pendingEmailInvites: PendingEmailInvite[];
  focusHistory: FocusSessionRecord[];
  localData: Record<string, unknown>;
  recoveryItems: RecoveryItem[];
  errors: string[];
  notes: string[];
}

const LOCAL_KEYS = [
  'flowboard.boards.v1',
  'flowboard.boards.corrupt-backup.v1',
  'flowboard.syncQueue.v1',
  'flowboard.syncQueue.corrupt-backup.v1',
  'flowboard.pomodoro.settings.v1',
  'flowboard.pomodoro.state.v1',
  'flowboard.pomodoro.history.v1',
] as const;

function parseLocalValue(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return raw;
  }
}

/** Snapshot local conhecido, sem varrer chaves de outros apps/origens. */
export function localDataSnapshot(
  storage: Pick<Storage, 'getItem'> | null =
    typeof localStorage === 'undefined' ? null : localStorage,
): Record<string, unknown> {
  if (!storage) return {};
  const snapshot: Record<string, unknown> = {};
  for (const key of LOCAL_KEYS) {
    try {
      const raw = storage.getItem(key);
      if (raw !== null) snapshot[key] = parseLocalValue(raw);
    } catch {
      snapshot[key] = { error: 'Não foi possível ler esta chave no aparelho.' };
    }
  }
  return snapshot;
}

export function buildDataExport(input: {
  session: Session;
  boards: ExportBoardData[];
  pendingEmailInvites?: PendingEmailInvite[];
  focusHistory?: FocusSessionRecord[];
  localData?: Record<string, unknown>;
  recoveryItems?: RecoveryItem[];
  errors?: string[];
  exportedAt?: string;
}): FlowBoardDataExport {
  const isDemo = input.session.kind === 'demo';
  return {
    app: 'FlowBoard',
    kind: 'personal-data-export',
    version: 1,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    mode: isDemo ? 'demo' : 'google',
    profile:
      input.session.kind === 'demo'
        ? { id: null, name: null, email: null }
        : {
            id: input.session.id,
            name: input.session.name,
            email: input.session.email,
          },
    boards: input.boards,
    pendingEmailInvites: input.pendingEmailInvites ?? [],
    focusHistory: input.focusHistory ?? [],
    localData: input.localData ?? {},
    recoveryItems: input.recoveryItems ?? [],
    errors: input.errors ?? [],
    notes: [
      'Tokens de convite e hashes de token não são exportados.',
      'E-mails de colegas não são incluídos; convites pendentes criados por você podem conter o e-mail convidado.',
      'A atividade exportada é a retornada pela API para cada quadro; erros de leitura, se houver, estão em errors.',
    ],
  };
}

export function dataExportFilename(date = new Date()): string {
  return `flowboard-meus-dados-${date.toISOString().slice(0, 10)}.json`;
}

export function downloadDataExport(payload: FlowBoardDataExport): void {
  downloadTextFile(dataExportFilename(), JSON.stringify(payload, null, 2));
}
