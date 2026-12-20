import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  captureDeletedCard,
  captureDeletedList,
  canRestoreDeleted,
  deleteCardOp,
  deleteListOp,
  restoreDeletedOp,
  UNDO_DELETE_WINDOW_MS,
} from '../store/boardOps.ts';
import type { Board } from '../types.ts';

function boardFixture(): Board {
  return {
    id: 'board-1',
    title: 'Quadro',
    labels: [{ id: 'label-1', name: 'Dev', color: 'violet' }],
    automations: {
      completeChecklistOnDone: true,
      moveOnChecklistComplete: true,
      prioritizeDueSoon: true,
    },
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    lists: [
      {
        id: 'list-a',
        title: 'A fazer',
        cards: [
          {
            id: 'card-1', title: 'Um', description: '', dueDate: null,
            priority: null, labelIds: [], checklist: [], comments: [],
            createdAt: '2026-12-20T00:00:00.000Z', completedAt: null,
          },
          {
            id: 'card-2', title: 'Dois', description: 'detalhe', dueDate: '2026-12-25',
            priority: 'high', labelIds: ['label-1'],
            checklist: [{ id: 'item-1', text: 'passo', done: true }],
            comments: [{
              id: 'comment-1', authorId: 'user-1', authorName: 'Souza',
              text: 'oi', createdAt: '2026-12-20T01:00:00.000Z',
            }],
            createdAt: '2026-12-20T00:00:00.000Z', completedAt: null,
          },
          {
            id: 'card-3', title: 'Três', description: '', dueDate: null,
            priority: null, labelIds: [], checklist: [], comments: [],
            createdAt: '2026-12-20T00:00:00.000Z', completedAt: null,
          },
        ],
      },
      { id: 'list-b', title: 'Fazendo', cards: [] },
      { id: 'list-c', title: 'Feito', isDone: true, cards: [] },
    ],
  };
}

test('desfazer cartão restaura conteúdo exato na posição original', () => {
  const board = boardFixture();
  const snapshot = captureDeletedCard(board, 'card-2');
  assert.ok(snapshot);
  const deleted = deleteCardOp(board, 'card-2');
  assert.deepEqual(deleted.lists[0].cards.map((card) => card.id), ['card-1', 'card-3']);
  const restored = restoreDeletedOp(deleted, snapshot);
  assert.deepEqual(restored.lists, board.lists);
});

test('desfazer lista restaura lista e cartões na posição original', () => {
  const board = boardFixture();
  const snapshot = captureDeletedList(board, 'list-a');
  assert.ok(snapshot);
  const deleted = deleteListOp(board, 'list-a');
  assert.deepEqual(deleted.lists.map((list) => list.id), ['list-b', 'list-c']);
  const restored = restoreDeletedOp(deleted, snapshot);
  assert.deepEqual(restored.lists, board.lists);
});

test('snapshot é cópia: editar o quadro depois não altera o capturado', () => {
  const board = boardFixture();
  const snapshot = captureDeletedCard(board, 'card-2');
  assert.ok(snapshot && snapshot.kind === 'card');
  board.lists[0].cards[1].title = 'Mudou';
  assert.equal(snapshot.card.title, 'Dois');
});

test('restauração é recusada se destino sumiu ou já existe duplicado', () => {
  const board = boardFixture();
  const cardSnapshot = captureDeletedCard(board, 'card-2');
  const listSnapshot = captureDeletedList(board, 'list-a');
  assert.ok(cardSnapshot && listSnapshot);
  // Cartão ainda presente: não duplica.
  assert.equal(canRestoreDeleted(board, cardSnapshot), false);
  assert.equal(restoreDeletedOp(board, cardSnapshot), board);
  // Lista de destino excluída depois: não ressuscita cartão órfão.
  const withoutList = deleteListOp(deleteCardOp(board, 'card-2'), 'list-a');
  assert.equal(canRestoreDeleted(withoutList, cardSnapshot), false);
  // Lista ainda presente: não duplica.
  assert.equal(canRestoreDeleted(board, listSnapshot), false);
  // Outro quadro: nunca restaura.
  assert.equal(canRestoreDeleted({ ...board, id: 'outro' }, listSnapshot), false);
});

test('janela de desfazer é curta e UI/stores expõem a ação', () => {
  assert.equal(UNDO_DELETE_WINDOW_MS, 10_000);
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  const demo = readFileSync(new URL('../store/useBoards.ts', import.meta.url), 'utf8');
  const cloud = readFileSync(new URL('../store/useCloudBoards.ts', import.meta.url), 'utf8');
  assert.match(app, /Desfazer/);
  assert.match(demo, /offerUndo\(snapshot\)/);
  // Na nuvem, desfazer passa pelo mutate (papel reconferido + fila).
  assert.match(cloud, /restoreDeletedOp\(boardNow, current\.snapshot\)/);
  assert.match(cloud, /if \(deleted\) offerUndo\(snapshot\)/);
});
