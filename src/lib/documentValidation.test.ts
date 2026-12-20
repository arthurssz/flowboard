import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateBoard, validateBoards } from './documentValidation.ts';

const validBoard = () => ({
  id: 'b1',
  title: 'Quadro',
  labels: [{ id: 'l1', name: 'Dev', color: 'violet' }],
  lists: [
    {
      id: 'list1',
      title: 'A fazer',
      cards: [
        {
          id: 'c1', title: 'Cartão', description: '', dueDate: '2026-12-20',
          priority: 'high', labelIds: ['l1'],
          checklist: [{ id: 'i1', text: 'Item', done: false }],
          comments: [{ id: 'm1', authorId: 'u1', authorName: 'Souza', text: 'Oi', createdAt: '2026-12-20T00:00:00Z' }],
          createdAt: '2026-12-20T00:00:00Z', completedAt: null,
        },
      ],
    },
  ],
  automations: { completeChecklistOnDone: true, moveOnChecklistComplete: true, prioritizeDueSoon: true },
  createdAt: '2026-12-20T00:00:00Z',
  updatedAt: '2026-12-20T00:00:00Z',
});

test('documento válido passa sem erros', () => {
  const result = validateBoard(validBoard());
  assert.equal(result.ok, true);
  assert.equal(result.board?.lists[0].cards[0].labelIds[0], 'l1');
});

test('etiqueta legada em texto é reparada', () => {
  const board = validBoard();
  board.labels = [];
  const card = board.lists[0].cards[0] as Record<string, unknown>;
  card.labelIds = [];
  card.label = 'Antiga';
  const result = validateBoard(board);
  assert.equal(result.ok, true);
  assert.equal(result.board?.labels[0].name, 'Antiga');
  assert.equal(result.board?.lists[0].cards[0].labelIds.length, 1);
});

test('estrutura, duplicidade, referência e enum inválidos são erros', () => {
  const board = validBoard() as Record<string, any>;
  board.lists[0].cards.push({ ...board.lists[0].cards[0] });
  board.lists[0].cards[0].labelIds = ['inexistente'];
  board.lists[0].cards[0].priority = 'urgente';
  board.lists[0].cards[0].dueDate = '2026-02-30';
  const result = validateBoard(board);
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /duplicado/);
  assert.match(result.errors.join(' '), /inexistente/);
  assert.match(result.errors.join(' '), /priority/);
  assert.match(result.errors.join(' '), /data válida/);
});

test('limites profundos são aplicados', () => {
  const board = validBoard() as Record<string, any>;
  board.title = 'x'.repeat(201);
  board.lists[0].cards[0].description = 'x'.repeat(20_001);
  board.lists[0].cards[0].checklist = Array.from({ length: 201 }, (_, i) => ({
    id: `i${i}`, text: 'item', done: false,
  }));
  const result = validateBoard(board);
  assert.equal(result.ok, false);
  assert.ok(result.errors.length >= 3);
});

test('coleção separa inválidos sem descartar válidos', () => {
  const result = validateBoards([validBoard(), { id: 'bad', lists: 'não' }, validBoard()]);
  assert.equal(result.ok, false);
  assert.equal(result.boards.length, 1);
  assert.equal(result.invalid.length, 2);
});
