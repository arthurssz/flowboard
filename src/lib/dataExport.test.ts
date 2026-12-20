import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildDataExport, dataExportFilename, localDataSnapshot } from './dataExport.ts';

test('exportação inclui perfil, quadros, colaboração e foco sem token', () => {
  const payload = buildDataExport({
    exportedAt: '2026-12-20T12:00:00.000Z',
    session: { kind: 'user', id: 'u1', name: 'Souza', email: 'souza@example.com' },
    boards: [{
      board: {
        id: 'b1', title: 'Portfólio', labels: [], lists: [],
        automations: {
          completeChecklistOnDone: true,
          moveOnChecklistComplete: true,
          prioritizeDueSoon: true,
        },
        createdAt: '2026-12-20T00:00:00.000Z',
        updatedAt: '2026-12-20T00:00:00.000Z',
      },
      role: 'owner',
      version: 3,
      members: [{
        userId: 'u1', role: 'owner', name: 'Souza',
        avatarUrl: null, joinedAt: '2026-12-20T00:00:00.000Z',
      }],
      invites: [{
        id: 'i1', boardId: 'b1', email: 'convidada@example.com', role: 'viewer',
        status: 'pending', expiresAt: '2027-01-03T00:00:00.000Z',
        createdAt: '2026-12-20T00:00:00.000Z',
      }],
      activity: [],
    }],
    focusHistory: [{ id: 'f1', completedAt: '2026-12-20T01:00:00.000Z', minutes: 25 }],
  });
  assert.equal(payload.profile.email, 'souza@example.com');
  assert.equal(payload.boards[0].invites[0].email, 'convidada@example.com');
  assert.equal(payload.focusHistory[0].minutes, 25);
  assert.doesNotMatch(JSON.stringify(payload), /token_hash|\"token\"/);
  assert.equal(dataExportFilename(new Date('2026-12-20T12:00:00Z')), 'flowboard-meus-dados-2026-12-20.json');
});

test('snapshot local lê só chaves conhecidas e preserva bruto inválido', () => {
  const values = new Map([
    ['flowboard.boards.v1', '[{"id":"b1"}]'],
    ['flowboard.syncQueue.corrupt-backup.v1', '{quebrado'],
    ['outra-chave', 'segredo'],
  ]);
  const snapshot = localDataSnapshot({ getItem: (key) => values.get(key) ?? null });
  assert.deepEqual(Object.keys(snapshot).sort(), [
    'flowboard.boards.v1',
    'flowboard.syncQueue.corrupt-backup.v1',
  ]);
  assert.equal(snapshot['flowboard.syncQueue.corrupt-backup.v1'], '{quebrado');
});

test('headers e documentos legais mantêm estado honesto e CSP restritiva', () => {
  const headers = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8');
  const privacy = readFileSync(new URL('../../public/privacidade.html', import.meta.url), 'utf8');
  const terms = readFileSync(new URL('../../public/termos.html', import.meta.url), 'utf8');
  assert.match(headers, /Content-Security-Policy:.*default-src 'self'/);
  assert.match(headers, /connect-src 'self' https:\/\/\*\.supabase\.co wss:\/\/\*\.supabase\.co/);
  assert.match(headers, /frame-ancestors 'none'/);
  assert.match(privacy, /Google.*Testing|modo de teste/i);
  assert.match(privacy, /mailto:flowboard\.contato@gmail\.com/);
  assert.match(terms, /mailto:flowboard\.contato@gmail\.com/);
  assert.match(terms, /não abra|não deve ser usado|projeto pessoal/i);
});
