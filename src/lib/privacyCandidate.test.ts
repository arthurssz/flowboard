import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const migration = readFileSync(
  new URL('../../supabase/migrations/0003_stage5_privacy_candidate.sql', import.meta.url),
  'utf8',
);
const share = readFileSync(
  new URL('../components/ShareDialog.tsx', import.meta.url),
  'utf8',
);

test('migration 0003 é candidata não aplicada e transacional', () => {
  assert.match(migration, /CANDIDATA/);
  assert.match(migration, /NÃO APLICADA/);
  assert.match(migration, /^begin;/m);
  assert.match(migration, /^commit;/m);
});

test('revogação candidata registra atividade sem e-mail/token', () => {
  assert.match(migration, /'invite_revoked'/);
  assert.match(migration, /log_activity_internal/);
  assert.doesNotMatch(migration, /log_activity_internal\([\s\S]*?v_invite\.email/);
});

test('exclusão candidata exige confirmação e anonimiza quadros alheios', () => {
  assert.match(migration, /delete_my_account\(p_confirmation text\)/);
  assert.match(migration, /p_confirmation, ''\) <> 'EXCLUIR'/);
  assert.match(migration, /Conta excluída/);
  assert.match(migration, /delete from auth\.users/);
  assert.match(migration, /revoke all on function public\.delete_my_account\(text\) from public, anon/);
});

test('link exibido é removido ao revogar o mesmo convite', () => {
  assert.match(share, /inviteId: created\.inviteId/);
  assert.match(share, /link\?\.inviteId === invite\.id/);
  assert.match(share, /setLink\(null\)/);
});
