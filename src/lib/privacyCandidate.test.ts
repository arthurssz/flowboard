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
const profile = readFileSync(
  new URL('../components/ProfileScreen.tsx', import.meta.url),
  'utf8',
);
const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');

test('migration 0003 é autorizada/testada, ainda não aplicada e transacional', () => {
  assert.match(migration, /Autorizada por Souza/);
  assert.match(migration, /testada em Postgres descartável/);
  assert.match(migration, /NÃO aplicada/);
  assert.match(migration, /^begin;/m);
  assert.match(migration, /^commit;/m);
});

test('revogação registra atividade sem e-mail/token', () => {
  assert.match(migration, /'invite_revoked'/);
  assert.match(migration, /log_activity_internal/);
  assert.doesNotMatch(migration, /log_activity_internal\([\s\S]*?v_invite\.email/);
});

test('exclusão exige confirmação e anonimiza quadros alheios', () => {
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

test('anonimização tem exceção estreita nos guards de histórico e updated_by', () => {
  assert.match(migration, /flowboard\.account_deletion/);
  assert.match(migration, /new\.actor_name = 'Conta excluída'/);
  assert.match(migration, /revoke all on function public\.sync_activity_log\(\) from public, anon, authenticated/);
  assert.match(migration, /revoke all on function public\.touch_board\(\) from public, anon, authenticated/);
});

test('UI de exclusão exige EXCLUIR, recomenda exportação e limpa sessão local', () => {
  assert.match(profile, /Recomendamos exportar/);
  assert.match(profile, /deleteConfirmation !== 'EXCLUIR'/);
  assert.match(profile, /Excluir minha conta definitivamente/);
  assert.match(profile, /role="alert"/);
  assert.match(app, /deleteMyAccount\(supabase, confirmation\)/);
  assert.match(app, /signOut\(\{ scope: 'local' \}\)/);
  assert.match(app, /flowboard\.syncQueue\.v1/);
});
