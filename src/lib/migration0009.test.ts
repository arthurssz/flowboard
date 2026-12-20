import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const migration = readFileSync(
  new URL(
    '../../supabase/migrations/0009_stage5_invite_token_contract_candidate.sql',
    import.meta.url,
  ),
  'utf8',
);
const cloud = readFileSync(new URL('./cloud.ts', import.meta.url), 'utf8');

test('migration 0009 elimina overloads e triggers legados de convite', () => {
  assert.match(migration, /CANDIDATA, NÃO aplicada/);
  assert.match(migration, /^begin;/m);
  assert.match(migration, /^commit;/m);
  assert.match(
    migration,
    /p\.proname in \('create_board_invite', 'accept_board_invite'\)/,
  );
  assert.match(migration, /drop routine if exists public\.%I\(%s\) cascade/);
  assert.match(
    migration,
    /t\.tgname <> 'flowboard_board_invites_before_write'/,
  );
  assert.match(migration, /drop trigger if exists %I on public\.board_invites/);
});

test('contrato 0009: invite_token retornado é o token do hash gravado', () => {
  // Retorno renomeado; token_hash nunca é a coluna retornada.
  assert.match(migration, /invite_token text/);
  assert.doesNotMatch(migration, /^\s+token text$/m);
  // Token forte gerado no servidor, hash calculado uma única vez.
  assert.match(migration, /v_token := encode\(gen_random_bytes\(32\), 'hex'\)/);
  assert.match(
    migration,
    /v_token_hash := encode\(digest\(v_token, 'sha256'\), 'hex'\)/,
  );
  assert.match(migration, /token_hash, role, status/);
  // Assert transacional contra reescrita do hash.
  assert.match(
    migration,
    /v_invite\.token_hash is distinct from v_token_hash/,
  );
  assert.match(migration, /invite token mismatch/);
  // Aceite explícito via função interna, grants só authenticated.
  assert.match(migration, /accept_invite_internal\(v_invite_id, v_user_id, false\)/);
  assert.match(
    migration,
    /grant execute on function public\.create_board_invite\(uuid, text, text\)\s+to authenticated/,
  );
  assert.doesNotMatch(migration, /grant execute[\s\S]*?to (public|anon)\s*;/);
  // Já-membro continua bloqueado (0008 preservada).
  assert.match(migration, /already member: esta pessoa já participa do quadro/);
});

test('cliente lê invite_token exato e nunca token/token_hash da RPC', () => {
  assert.match(cloud, /inviteTokenFromRpc\(row\?\.invite_token\)/);
  assert.doesNotMatch(cloud, /row\?\.token\b/);
  assert.doesNotMatch(cloud, /row\?\.token_hash/);
});
