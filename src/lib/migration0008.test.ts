import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const migration = readFileSync(
  new URL(
    '../../supabase/migrations/0008_stage5_invite_fixes_candidate.sql',
    import.meta.url,
  ),
  'utf8',
);

test('migration 0008 candidata bloqueia convite para quem já é membro', () => {
  assert.match(migration, /CANDIDATA, NÃO aplicada/);
  assert.match(migration, /^begin;/m);
  assert.match(migration, /^commit;/m);
  // Checagem de membership por e-mail antes de gerar token.
  assert.match(migration, /join auth\.users u on u\.id = m\.user_id/);
  assert.match(migration, /already member: esta pessoa já participa do quadro/);
  // Pendentes antigos para membro são revogados, sem apagar linhas.
  assert.match(migration, /set status = 'revoked'/);
  assert.doesNotMatch(migration, /delete from public\.board_invites/i);
  // Pendente duplicado continua bloqueado.
  assert.match(migration, /duplicate invite: já existe um convite pendente/);
});

test('migration 0008 aceita link inteiro e preserva hash/expiração', () => {
  // Extrai hex de 64 do token puro ou do link colado.
  assert.match(migration, /regexp_match\(coalesce\(p_token, ''\), '\(\[0-9a-fA-F\]\{64\}\)'\)/);
  // Só hash no banco; token em claro nunca é gravado.
  assert.match(migration, /encode\(digest\(v_token, 'sha256'\), 'hex'\)/);
  assert.match(migration, /token_hash,[\s\S]*?encode\(digest\(v_token, 'sha256'\), 'hex'\)/);
  // Sem auto-join: aceite segue via função interna explícita.
  assert.match(migration, /accept_invite_internal\(v_invite_id, v_user_id, false\)/);
  assert.match(migration, /require_authenticated_user\(\)/);
  // Grants só para authenticated.
  assert.match(migration, /grant execute on function public\.accept_board_invite\(text\)\s+to authenticated/);
  assert.doesNotMatch(migration, /grant execute[\s\S]*?to (public|anon)\s*;/);
});
