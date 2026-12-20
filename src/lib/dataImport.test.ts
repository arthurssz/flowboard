import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDataExport } from './dataExport.ts';
import { parseFlowBoardImport } from './dataImport.ts';
import { DEFAULT_BOARD_AUTOMATIONS, type Board } from '../types.ts';

function sampleBoard(): Board {
  return {
    id: 'board-original',
    title: 'Portfólio',
    labels: [{ id: 'label-original', name: 'Dev', color: 'violet' }],
    lists: [{
      id: 'list-original',
      title: 'A fazer',
      cards: [{
        id: 'card-original',
        title: 'Importar backup',
        description: '',
        dueDate: null,
        priority: 'high',
        labelIds: ['label-original'],
        checklist: [{ id: 'check-original', text: 'Validar', done: true }],
        comments: [{
          id: 'comment-original',
          authorId: 'user-original',
          authorName: 'Souza',
          text: 'Cópia segura',
          createdAt: '2026-12-20T00:00:00.000Z',
        }],
        createdAt: '2026-12-20T00:00:00.000Z',
        completedAt: null,
      }],
    }],
    automations: { ...DEFAULT_BOARD_AUTOMATIONS },
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
  };
}

function exportText(board: Board = sampleBoard()): string {
  return JSON.stringify(buildDataExport({
    session: { kind: 'demo' },
    exportedAt: '2026-12-20T12:00:00.000Z',
    boards: [{ board, role: null, version: null, members: [], invites: [], activity: [] }],
  }));
}

test('importação valida exportação e cria cópia com todos os ids novos', () => {
  let sequence = 0;
  const preview = parseFlowBoardImport(
    exportText(),
    () => `novo-${++sequence}`,
    '2026-12-20T15:00:00.000Z',
  );
  assert.deepEqual(preview.errors, []);
  assert.equal(preview.sourceMode, 'demo');
  assert.deepEqual(preview.counts, {
    boards: 1, lists: 1, cards: 1, checklistItems: 1, comments: 1, labels: 1,
  });
  const copy = preview.boards[0];
  assert.equal(copy.title, 'Portfólio (cópia importada)');
  assert.notEqual(copy.id, 'board-original');
  assert.notEqual(copy.lists[0].id, 'list-original');
  assert.notEqual(copy.lists[0].cards[0].id, 'card-original');
  assert.equal(copy.lists[0].cards[0].labelIds[0], copy.labels[0].id);
  assert.notEqual(copy.lists[0].cards[0].checklist[0].id, 'check-original');
  assert.notEqual(copy.lists[0].cards[0].comments[0].authorId, 'user-original');
  assert.equal(copy.createdAt, '2026-12-20T15:00:00.000Z');
});

test('importação rejeita arquivo estranho, JSON quebrado e quadro inválido sem importar parcial', () => {
  assert.match(parseFlowBoardImport('{quebrado').errors[0], /JSON válido/);
  assert.match(parseFlowBoardImport('{"app":"Outro"}').errors[0], /não é uma exportação/);
  const invalid = sampleBoard();
  invalid.lists[0].cards[0].labelIds = ['etiqueta-inexistente'];
  const preview = parseFlowBoardImport(exportText(invalid));
  assert.equal(preview.boards.length, 0);
  assert.match(preview.errors.join(' '), /etiqueta inexistente/);
});

test('importação limita arquivo e quantidade de quadros', () => {
  const payload = JSON.parse(exportText()) as { boards: unknown[] };
  payload.boards = Array.from({ length: 101 }, () => payload.boards[0]);
  assert.match(parseFlowBoardImport(JSON.stringify(payload)).errors[0], /100 quadros/);
});
