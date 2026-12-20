import type { Board } from '../types.ts';
import { validateBoard } from './documentValidation.ts';

export type SyncOperationKind = 'upsert' | 'delete' | 'activity';

export interface SyncQueueItem {
  id: string;
  userId: string;
  boardId: string;
  kind: SyncOperationKind;
  /** Snapshot mais recente; ausente em exclusão. */
  board?: Board;
  activity?: { type: string; message: string };
  /** null = quadro ainda não existe na nuvem (insert). */
  expectedVersion: number | null;
  attempts: number;
  nextAttemptAt: number;
  createdAt: number;
  updatedAt: number;
  lastError?: string;
  blockedByConflict?: boolean;
}

export const SYNC_QUEUE_KEY = 'flowboard.syncQueue.v1';
export const MAX_SYNC_ATTEMPTS_BEFORE_LONG_BACKOFF = 8;

export function syncBackoffMs(attempts: number): number {
  const exponent = Math.min(Math.max(attempts - 1, 0), 8);
  return Math.min(5 * 60_000, 1_000 * 2 ** exponent);
}

/**
 * Enfileira coalescendo por usuário+quadro: só o estado final importa.
 * Excluir um quadro que ainda nem foi inserido cancela as duas operações;
 * editar depois de excluir (ressurreição local explícita) vira upsert.
 */
export function enqueueSync(
  queue: SyncQueueItem[],
  item: Omit<SyncQueueItem, 'id' | 'attempts' | 'nextAttemptAt' | 'createdAt' | 'updatedAt'> &
    Partial<Pick<SyncQueueItem, 'attempts' | 'nextAttemptAt' | 'createdAt' | 'updatedAt'>>,
  now = Date.now(),
): SyncQueueItem[] {
  const existing = item.kind === 'activity'
    ? undefined
    : queue.find(
        (candidate) =>
          candidate.userId === item.userId &&
          candidate.boardId === item.boardId &&
          candidate.kind !== 'activity',
      );
  // Excluir o quadro cancela também atividades ainda não enviadas:
  // depois da exclusão elas não poderiam ser registradas e não devem
  // ressuscitar nem ficar tentando para sempre.
  const rest = queue.filter(
    (candidate) =>
      candidate !== existing &&
      !(
        item.kind === 'delete' &&
        candidate.userId === item.userId &&
        candidate.boardId === item.boardId &&
        candidate.kind === 'activity'
      ),
  );

  if (
    existing?.kind === 'upsert' &&
    existing.expectedVersion === null &&
    item.kind === 'delete'
  ) {
    return rest;
  }

  const next: SyncQueueItem = {
    id: existing?.id ?? (item.kind === 'activity' ? `${item.userId}:${item.boardId}:activity:${now}:${Math.random().toString(36).slice(2)}` : `${item.userId}:${item.boardId}`),
    userId: item.userId,
    boardId: item.boardId,
    kind: item.kind,
    board: item.kind === 'upsert' ? item.board : undefined,
    activity: item.kind === 'activity' ? item.activity : undefined,
    expectedVersion:
      item.kind === 'upsert' && existing?.kind === 'upsert'
        ? existing.expectedVersion
        : item.expectedVersion,
    attempts: item.attempts ?? existing?.attempts ?? 0,
    nextAttemptAt: item.nextAttemptAt ?? now,
    createdAt: item.createdAt ?? existing?.createdAt ?? now,
    updatedAt: item.updatedAt ?? now,
    lastError: item.lastError,
    blockedByConflict: item.blockedByConflict ?? false,
  };
  return [...rest, next].sort((a, b) => a.createdAt - b.createdAt);
}

export function removeSyncItem(
  queue: SyncQueueItem[],
  userId: string,
  boardId: string,
  options: { kind?: SyncOperationKind; id?: string } = {},
): SyncQueueItem[] {
  return queue.filter(
    (item) =>
      item.userId !== userId ||
      item.boardId !== boardId ||
      (options.kind !== undefined && item.kind !== options.kind) ||
      (options.id !== undefined && item.id !== options.id),
  );
}

/**
 * Conclui somente o upsert confirmado e libera as atividades do mesmo
 * quadro para envio em seguida. Atividades são itens independentes:
 * removê-las junto com o documento foi a causa de comentários/movimentos
 * salvos sem aparecer em Atividades.
 */
export function completeSyncUpsert(
  queue: SyncQueueItem[],
  userId: string,
  boardId: string,
  upsertId: string,
  now = Date.now(),
): SyncQueueItem[] {
  return queue
    .filter(
      (item) =>
        !(
          item.userId === userId &&
          item.boardId === boardId &&
          item.kind === 'upsert' &&
          item.id === upsertId
        ),
    )
    .map((item) =>
      item.userId === userId &&
      item.boardId === boardId &&
      item.kind === 'activity' &&
      !item.blockedByConflict
        ? { ...item, nextAttemptAt: Math.min(item.nextAttemptAt, now), updatedAt: now }
        : item,
    );
}

export type RealtimeBoardDecision =
  | 'ignore-stale'
  | 'ignore-pending-delete'
  | 'confirm-own-insert'
  | 'conflict'
  | 'apply';

/**
 * Decide o que fazer com um quadro recebido pelo Realtime.
 *
 * O INSERT da própria criação pode voltar pelo Realtime antes de a
 * resposta do insert/leitura de versão terminar. Nesse instante ainda
 * não há versão conhecida e o quadro está dirty (ex.: cartão adicionado
 * logo após criar), mas não é edição concorrente: é a confirmação da
 * base. Só tratamos como echo próprio quando todas as condições batem:
 * evento INSERT, versão inicial 1, dono é a própria pessoa, há upsert
 * pendente com expectedVersion null e não há conflito já aberto.
 * Versão maior que 1, dono diferente ou conflito existente continuam
 * sendo conflito real e nunca são mascarados.
 */
export function decideRealtimeBoard(input: {
  eventType: string;
  userId: string;
  remoteOwnerId: string;
  remoteVersion: number;
  knownVersion: number | undefined;
  dirty: boolean;
  hasConflict: boolean;
  pending: Pick<SyncQueueItem, 'kind' | 'expectedVersion' | 'blockedByConflict'> | undefined;
}): RealtimeBoardDecision {
  if (input.pending?.kind === 'delete') return 'ignore-pending-delete';
  if (input.knownVersion !== undefined && input.remoteVersion <= input.knownVersion) {
    return 'ignore-stale';
  }
  if (input.pending?.kind === 'upsert' && input.pending.expectedVersion === null) {
    const ownInsertEcho =
      input.eventType === 'INSERT' &&
      input.remoteVersion === 1 &&
      input.remoteOwnerId === input.userId &&
      !input.pending.blockedByConflict &&
      !input.hasConflict;
    return ownInsertEcho ? 'confirm-own-insert' : 'conflict';
  }
  return input.dirty ? 'conflict' : 'apply';
}

/**
 * Rebasa a criação pendente para a versão confirmada pelo echo próprio.
 * A edição local mais recente (ex.: cartão rápido) continua na fila e
 * passa a salvar como update sobre essa versão, em vez de tentar outro
 * insert ou abrir conflito.
 */
export function confirmOwnInsertInQueue(
  queue: SyncQueueItem[],
  userId: string,
  boardId: string,
  remoteVersion: number,
  now = Date.now(),
): SyncQueueItem[] {
  return queue.map((item) =>
    item.userId === userId &&
    item.boardId === boardId &&
    item.kind === 'upsert' &&
    item.expectedVersion === null
      ? {
          ...item,
          expectedVersion: remoteVersion,
          attempts: 0,
          nextAttemptAt: now,
          updatedAt: now,
          lastError: undefined,
          blockedByConflict: false,
        }
      : item,
  );
}

export function markSyncFailure(
  queue: SyncQueueItem[],
  userId: string,
  boardId: string,
  error: unknown,
  now = Date.now(),
  itemId?: string,
): SyncQueueItem[] {
  return queue.map((item) => {
    if (
      item.userId !== userId ||
      item.boardId !== boardId ||
      (itemId !== undefined ? item.id !== itemId : item.kind === 'activity')
    ) return item;
    const attempts = item.attempts + 1;
    return {
      ...item,
      attempts,
      nextAttemptAt: now + syncBackoffMs(attempts),
      updatedAt: now,
      lastError: error instanceof Error ? error.message : String(error),
    };
  });
}

export function markSyncConflict(
  queue: SyncQueueItem[],
  userId: string,
  boardId: string,
  now = Date.now(),
): SyncQueueItem[] {
  // Só o documento fica bloqueado. Atividades sobrevivem ao conflito e
  // são enviadas depois que a pessoa escolhe manter a versão local;
  // descartar a versão local remove a fila inteira explicitamente.
  return queue.map((item) =>
    item.userId === userId && item.boardId === boardId && item.kind !== 'activity'
      ? { ...item, blockedByConflict: true, updatedAt: now, lastError: 'Conflito de versão.' }
      : item,
  );
}

export function dueSyncItems(
  queue: SyncQueueItem[],
  userId: string,
  now = Date.now(),
  force = false,
): SyncQueueItem[] {
  return queue
    .filter(
      (item) =>
        item.userId === userId &&
        !item.blockedByConflict &&
        (force || item.nextAttemptAt <= now),
    )
    .sort((a, b) => {
      // Documento antes da atividade que o descreve; dentro do mesmo
      // tipo, preserva a ordem de criação.
      const rank = (item: SyncQueueItem) => (item.kind === 'activity' ? 1 : 0);
      return rank(a) - rank(b) || a.createdAt - b.createdAt;
    });
}

export function serializeSyncQueue(queue: SyncQueueItem[]): string {
  return JSON.stringify({ version: 1, items: queue });
}

export function parseSyncQueue(raw: string | null): {
  queue: SyncQueueItem[];
  errors: string[];
} {
  if (!raw) return { queue: [], errors: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { queue: [], errors: ['Fila de sincronização corrompida (JSON inválido).'] };
  }
  const items =
    typeof parsed === 'object' && parsed !== null && 'items' in parsed
      ? (parsed as { items?: unknown }).items
      : parsed;
  if (!Array.isArray(items)) {
    return { queue: [], errors: ['Fila de sincronização corrompida (formato inválido).'] };
  }

  const queue: SyncQueueItem[] = [];
  const errors: string[] = [];
  items.forEach((rawItem, index) => {
    if (typeof rawItem !== 'object' || rawItem === null) {
      errors.push(`Item ${index} da fila é inválido.`);
      return;
    }
    const item = rawItem as Partial<SyncQueueItem>;
    if (
      typeof item.userId !== 'string' ||
      typeof item.boardId !== 'string' ||
      (item.kind !== 'upsert' && item.kind !== 'delete' && item.kind !== 'activity') ||
      !(item.expectedVersion === null || typeof item.expectedVersion === 'number')
    ) {
      errors.push(`Item ${index} da fila é inválido.`);
      return;
    }
    let board: Board | undefined;
    let activity: SyncQueueItem['activity'];
    if (item.kind === 'activity') {
      if (
        typeof item.activity?.type !== 'string' ||
        typeof item.activity?.message !== 'string'
      ) {
        errors.push(`Atividade pendente ${item.boardId} está inválida.`);
        return;
      }
      activity = item.activity;
    }
    if (item.kind === 'upsert') {
      const validation = validateBoard(item.board);
      if (!validation.ok || !validation.board || validation.board.id !== item.boardId) {
        errors.push(`Quadro pendente ${item.boardId} está inválido e foi preservado para recuperação.`);
        return;
      }
      board = validation.board;
    }
    queue.push({
      id: typeof item.id === 'string' ? item.id : `${item.userId}:${item.boardId}`,
      userId: item.userId,
      boardId: item.boardId,
      kind: item.kind,
      board,
      activity,
      expectedVersion: item.expectedVersion,
      attempts: typeof item.attempts === 'number' ? item.attempts : 0,
      nextAttemptAt: typeof item.nextAttemptAt === 'number' ? item.nextAttemptAt : 0,
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
      lastError: typeof item.lastError === 'string' ? item.lastError : undefined,
      blockedByConflict: item.blockedByConflict === true,
    });
  });
  return { queue, errors };
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function loadSyncQueue(storage: StorageLike): {
  queue: SyncQueueItem[];
  errors: string[];
  raw: string | null;
} {
  const raw = storage.getItem(SYNC_QUEUE_KEY);
  return { ...parseSyncQueue(raw), raw };
}

/** Retorna false em quota/indisponibilidade em vez de fingir que persistiu. */
export function saveSyncQueue(storage: StorageLike, queue: SyncQueueItem[]): boolean {
  try {
    if (queue.length === 0) storage.removeItem(SYNC_QUEUE_KEY);
    else storage.setItem(SYNC_QUEUE_KEY, serializeSyncQueue(queue));
    return true;
  } catch {
    return false;
  }
}
