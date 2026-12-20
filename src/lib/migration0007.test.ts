import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const migration = readFileSync(
  new URL(
    '../../supabase/migrations/0007_stage5_log_activity_authorization_candidate.sql',
    import.meta.url,
  ),
  'utf8',
);

test('migration 0007 candidata fecha bypass NULL de log_activity', () => {
  assert.match(migration, /CANDIDATA, NÃO aplicada/);
  assert.match(migration, /^begin;/m);
  assert.match(migration, /^commit;/m);

  // Helpers booleanos nunca retornam NULL para não-membro.
  assert.match(
    migration,
    /coalesce\(public\.board_role\(p_board_id\) is not null, false\)/,
  );
  assert.match(
    migration,
    /coalesce\(public\.board_role\(p_board_id\) in \('owner', 'editor'\), false\)/,
  );
  assert.match(
    migration,
    /coalesce\(public\.board_role\(p_board_id\) = 'owner', false\)/,
  );

  // log_activity confere membership diretamente e nega papel ausente.
  assert.match(migration, /from public\.board_members m/);
  assert.match(migration, /m\.user_id = v_user_id/);
  assert.match(
    migration,
    /if v_role is null or v_role not in \('owner', 'editor'\) then/,
  );
  assert.match(migration, /errcode = '42501'/);

  // Somente tipos cliente; eventos internos seguem fora da allowlist.
  for (const type of [
    'card_created',
    'card_moved',
    'card_deleted',
    'card_commented',
    'automation',
  ]) {
    assert.match(migration, new RegExp(`'${type}'`));
  }
  assert.doesNotMatch(
    migration,
    /v_type not in \([\s\S]*?'(board_created|member_joined|invite_created|invite_revoked|member_role)'/,
  );

  // Ator derivado da sessão e função interna fechada ao cliente.
  assert.match(migration, /v_user_id := public\.require_authenticated_user\(\)/);
  assert.match(
    migration,
    /log_activity_internal\(\s+p_board_id, v_user_id, v_type, v_message, v_metadata\s+\)/,
  );
  assert.match(
    migration,
    /revoke all on function\s+public\.log_activity_internal\(uuid, uuid, text, text, jsonb\)\s+from public, anon, authenticated/,
  );
  assert.match(
    migration,
    /grant execute on function[\s\S]*public\.log_activity\(uuid, text, text, jsonb\)\s+to authenticated/,
  );
  assert.doesNotMatch(
    migration,
    /grant execute on function[\s\S]*?to (public|anon)\s*;/,
  );
});
