import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  dueSyncItems,
  enqueueSync,
  loadSyncQueue,
  markSyncFailure,
  parseSyncQueue,
  saveSyncQueue,
  serializeSyncQueue,
  syncBackoffMs,
  type SyncQueueItem,
} from './syncQueue.ts';
import { preserveCorruptRaw, recoveryExportPayload } from './recovery.ts';
import type { Board } from '../types.ts';

const board = (title = 'Quadro'): Board => ({
  id: 'b1', title, labels: [], lists: [],
  automations: { completeChecklistOnDone: true, moveOnChecklistComplete: true, prioritizeDueSoon: true },
  createdAt: '2026-12-20T00:00:00Z', updatedAt: '2026-12-20T00:00:00Z',
});

const upsert = (expectedVersion: number | null, title?: string) => ({
  userId: 'u1', boardId: 'b1', kind: 'upsert' as const,
  board: board(title), expectedVersion,
});

test('fila coalesce edições mantendo versão esperada original', () => {
  let queue: SyncQueueItem[] = [];
  queue = enqueueSync(queue, upsert(3, 'Um'), 100);
  queue = enqueueSync(queue, upsert(99, 'Dois'), 200);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].board?.title, 'Dois');
  assert.equal(queue[0].expectedVersion, 3);
});

test('excluir quadro ainda não inserido cancela fila', () => {
  let queue = enqueueSync([], upsert(null), 100);
  queue = enqueueSync(queue, {
    userId: 'u1', boardId: 'b1', kind: 'delete', expectedVersion: 1,
  }, 200);
  assert.deepEqual(queue, []);
});

test('exclusão de quadro existente vence edição pendente', () => {
  let queue = enqueueSync([], upsert(2), 100);
  queue = enqueueSync(queue, {
    userId: 'u1', boardId: 'b1', kind: 'delete', expectedVersion: 2,
  }, 200);
  assert.equal(queue[0].kind, 'delete');
  assert.equal(queue[0].board, undefined);
});

test('falha agenda retry com backoff e due respeita horário', () => {
  let queue = enqueueSync([], upsert(1), 1_000);
  queue = markSyncFailure(queue, 'u1', 'b1', new Error('offline'), 1_000);
  assert.equal(queue[0].attempts, 1);
  assert.equal(queue[0].nextAttemptAt, 1_000 + syncBackoffMs(1));
  assert.equal(dueSyncItems(queue, 'u1', 1_500).length, 0);
  assert.equal(dueSyncItems(queue, 'u1', 1_500, true).length, 1);
});

test('fila serializa, valida e rejeita item corrompido', () => {
  const queue = enqueueSync([], upsert(null), 100);
  const parsed = parseSyncQueue(serializeSyncQueue(queue));
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.queue[0].board?.id, 'b1');
  assert.equal(parseSyncQueue('{quebrado').errors.length, 1);
  const invalid = parseSyncQueue(JSON.stringify({ items: [{ userId: 'u1', boardId: 'b1', kind: 'upsert', expectedVersion: null, board: { id: 'outro', lists: [] } }] }));
  assert.equal(invalid.queue.length, 0);
  assert.equal(invalid.errors.length, 1);
});

test('storage quota retorna false sem fingir persistência', () => {
  const storage = {
    getItem: () => null,
    setItem: () => { throw new Error('quota'); },
    removeItem: () => undefined,
  };
  assert.equal(saveSyncQueue(storage, enqueueSync([], upsert(1), 100)), false);
  assert.deepEqual(loadSyncQueue({ ...storage, getItem: () => null }).queue, []);
});

test('backup corrompido não é sobrescrito e export preserva bruto', () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
  assert.equal(preserveCorruptRaw(storage, 'backup', 'primeiro'), true);
  assert.equal(preserveCorruptRaw(storage, 'backup', 'segundo'), true);
  assert.equal(data.get('backup'), 'primeiro');
  const payload = JSON.parse(recoveryExportPayload({
    exportedAt: '2026-12-20T00:00:00Z',
    items: [{ id: 'b1', title: 'Teste', source: 'cloud', raw: { lists: 'x' }, errors: ['inválido'] }],
  }));
  assert.equal(payload.items[0].raw.lists, 'x');
});

test('atividades pendentes não coalescem com o quadro', () => {
  let queue = enqueueSync([], upsert(null), 100);
  queue = enqueueSync(queue, {
    userId: 'u1', boardId: 'b1', kind: 'activity',
    activity: { type: 'card_created', message: 'criou' }, expectedVersion: null,
  }, 200);
  queue = enqueueSync(queue, upsert(null, 'Editado'), 300);
  assert.equal(queue.length, 2);
  assert.equal(queue.find((item) => item.kind === 'upsert')?.board?.title, 'Editado');
  assert.equal(parseSyncQueue(serializeSyncQueue(queue)).queue.length, 2);
});
