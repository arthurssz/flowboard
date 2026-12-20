import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  buildInviteLink,
  collaborationError,
  extractInviteToken,
  collaborationLoading,
  collaborationReady,
  friendlyCollaborationError,
  inviteDisplayStatus,
  inviteTokenFromRpc,
  isRetryableInviteError,
  isValidEmail,
  mapActivityRow,
  mapInviteRow,
  mapMemberRow,
  mapPendingEmailInviteRow,
  normalizeEmail,
} from './collaboration.ts';
import { IDLE_COLLABORATION } from '../types.ts';

test('estados de colaboração são independentes por seção', () => {
  let state = collaborationLoading(IDLE_COLLABORATION, 'members');
  state = collaborationReady(state, 'activity');
  state = collaborationError(state, 'members', 'falhou');
  assert.equal(state.members, 'error');
  assert.equal(state.activity, 'ready');
  assert.equal(state.errors.members, 'falhou');
  state = collaborationLoading(state, 'members');
  assert.equal(state.members, 'loading');
  assert.equal(state.errors.members, undefined);
});

test('mapeamento de membro não expõe e-mail e rejeita papel inválido', () => {
  const member = mapMemberRow({
    user_id: 'u1', role: 'editor', display_name: 'Maria',
    email: 'maria@exemplo.com', avatar_url: null, joined_at: '2026-12-20T00:00:00Z',
  });
  assert.equal(member?.name, 'Maria');
  assert.equal(member?.email, undefined);
  assert.equal(mapMemberRow({ user_id: 'u2', role: 'admin' }), null);
});

test('convite expirado é derivado e e-mail é normalizado/validado', () => {
  assert.equal(normalizeEmail('  Maria@Exemplo.COM '), 'maria@exemplo.com');
  assert.equal(isValidEmail('maria@exemplo.com'), true);
  assert.equal(isValidEmail('maria@'), false);
  assert.equal(
    inviteDisplayStatus(
      { status: 'pending', expiresAt: '2026-12-19T00:00:00Z' },
      new Date('2026-12-20T00:00:00Z'),
    ),
    'expired',
  );
  const invite = mapInviteRow({
    id: 'i1', board_id: 'b1', email: 'maria@exemplo.com', role: 'viewer',
    status: 'pending', expires_at: '2999-01-01T00:00:00Z', created_at: '2026-12-20T00:00:00Z',
  });
  assert.equal(invite?.status, 'pending');
});

test('atividade e convite por e-mail mapeiam RPC sem campos sensíveis', () => {
  const activity = mapActivityRow({
    id: 42, board_id: 'b1', actor_id: 'u1', actor_name: 'Maria',
    type: 'card_created', message: 'criou um cartão', created_at: '2026-12-20T00:00:00Z',
  });
  assert.equal(activity?.id, '42');
  const pending = mapPendingEmailInviteRow({
    invite_id: 'i1', board_id: 'b1', board_title: 'Portfólio', role: 'editor',
    invited_by_name: 'Souza', expires_at: '2999-01-01T00:00:00Z', created_at: '2026-12-20T00:00:00Z',
  });
  assert.equal(pending?.boardTitle, 'Portfólio');
});

test('erros de convite distinguem retry transitório de definitivo', () => {
  assert.equal(isRetryableInviteError(new Error('network timeout')), true);
  assert.equal(isRetryableInviteError(new Error('invalid invite')), false);
  assert.match(
    friendlyCollaborationError(new Error('invite email mismatch'), 'fallback'),
    /outro e-mail/,
  );
});

test('criação de quadro não usa RETURNING antes da membership existir', () => {
  const cloud = readFileSync(new URL('./cloud.ts', import.meta.url), 'utf8');
  const insert = cloud.slice(
    cloud.indexOf('export async function insertCloudBoard'),
    cloud.indexOf('/**\n * Salva o quadro'),
  );
  assert.match(insert, /\.insert\(\{/);
  assert.doesNotMatch(insert, /\.insert\(\{[\s\S]*?\}\)\s*\.select/);
  assert.match(insert, /\.select\('version'\)[\s\S]*\.eq\('id', board\.id\)/);
});

test('token de convite é extraído de link, hash e valor cru', () => {
  const token = 'a'.repeat(64);
  assert.equal(extractInviteToken(token), token);
  assert.equal(extractInviteToken(token.toUpperCase()), token);
  assert.equal(
    extractInviteToken(`https://flowboard-souza.pages.dev/?invite=${token}`),
    token,
  );
  assert.equal(
    extractInviteToken(`https://exemplo.com/#invite=${token}&x=1`),
    token,
  );
  assert.equal(extractInviteToken('  ' + token + '  '), token);
  assert.equal(extractInviteToken('curto'), null);
  assert.equal(extractInviteToken(null), null);
  assert.equal(
    buildInviteLink('https://exemplo.com', '/', token.toUpperCase()),
    `https://exemplo.com/?invite=${token}`,
  );
  assert.throws(() => buildInviteLink('https://exemplo.com', '/', 'x'));
  // Contrato RPC: só hex64 exato vira link; valor mais longo,
  // URL ou hash com prefixo nunca é recortado para 64 caracteres.
  assert.equal(inviteTokenFromRpc(token), token);
  assert.equal(inviteTokenFromRpc(token.toUpperCase()), token);
  assert.equal(inviteTokenFromRpc(token + 'ab'), null);
  assert.equal(inviteTokenFromRpc(`https://exemplo.com/?invite=${token}`), null);
  assert.equal(inviteTokenFromRpc(undefined), null);
  assert.equal(extractInviteToken(token + 'ab'), null);
  assert.equal(extractInviteToken(`texto ${token} texto`), null);
  assert.throws(() => buildInviteLink('https://exemplo.com', '/', token + 'ab'));
});

test('erro de já membro não vira convite pendente duplicado', () => {
  assert.match(
    friendlyCollaborationError(
      new Error('already member: esta pessoa já participa do quadro.'),
      'fallback',
    ),
    /já participa/,
  );
  assert.match(
    friendlyCollaborationError(new Error('duplicate invite: pendente'), 'fallback'),
    /pendente/,
  );
});
