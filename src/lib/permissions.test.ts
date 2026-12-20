import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canDeleteBoard,
  canDeleteCloudBoard,
  canEdit,
  canEditCloud,
  canManageMembers,
  inviteIsUsable,
  isReadOnly,
  isReadOnlyCloud,
  roleAfterInvite,
} from './permissions.ts';

/**
 * Testes leves da lógica pura de papéis (Etapa 3).
 * Rode com `npm test` (usa o test runner do próprio Node).
 */

test('demo (sem papel) pode tudo no próprio aparelho', () => {
  assert.equal(canEdit(null), true);
  assert.equal(canDeleteBoard(null), true);
  assert.equal(isReadOnly(null), false);
  // Compartilhar é recurso da nuvem: sem papel, não gerencia membros.
  assert.equal(canManageMembers(null), false);
});

test('dono e editor editam; leitor só lê', () => {
  assert.equal(canEdit('owner'), true);
  assert.equal(canEdit('editor'), true);
  assert.equal(canEdit('viewer'), false);
  assert.equal(isReadOnly('viewer'), true);
  assert.equal(isReadOnly('editor'), false);
});

test('só o dono gerencia membros e exclui o quadro', () => {
  assert.equal(canManageMembers('owner'), true);
  assert.equal(canManageMembers('editor'), false);
  assert.equal(canManageMembers('viewer'), false);
  assert.equal(canDeleteBoard('owner'), true);
  assert.equal(canDeleteBoard('editor'), false);
  assert.equal(canDeleteBoard('viewer'), false);
});

test('aceitar convite nunca rebaixa quem já é membro', () => {
  assert.equal(roleAfterInvite(null, 'viewer'), 'viewer');
  assert.equal(roleAfterInvite(null, 'editor'), 'editor');
  assert.equal(roleAfterInvite('viewer', 'editor'), 'editor');
  assert.equal(roleAfterInvite('editor', 'viewer'), 'editor');
  assert.equal(roleAfterInvite('owner', 'viewer'), 'owner');
});

test('convite só é utilizável pendente e dentro do prazo', () => {
  const now = new Date('2026-12-20T12:00:00Z');
  assert.equal(
    inviteIsUsable({ status: 'pending', expiresAt: '2026-12-27T12:00:00Z' }, now),
    true,
  );
  assert.equal(
    inviteIsUsable({ status: 'pending', expiresAt: '2026-12-19T12:00:00Z' }, now),
    false,
  );
  assert.equal(
    inviteIsUsable({ status: 'revoked', expiresAt: '2026-12-27T12:00:00Z' }, now),
    false,
  );
  assert.equal(
    inviteIsUsable({ status: 'accepted', expiresAt: '2026-12-27T12:00:00Z' }, now),
    false,
  );
});


test('na nuvem papel desconhecido nunca vira demo editável', () => {
  assert.equal(canEditCloud(null), false);
  assert.equal(canEditCloud(undefined), false);
  assert.equal(isReadOnlyCloud(null), true);
  assert.equal(canDeleteCloudBoard(null), false);
  assert.equal(canEditCloud('editor'), true);
});
