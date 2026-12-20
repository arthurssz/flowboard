import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const migration = readFileSync(
  new URL('../../supabase/migrations/0004_stage5_retention_candidate.sql', import.meta.url),
  'utf8',
);

test('migration 0004 aplicada preserva cabeçalho histórico e é transacional', () => {
  assert.match(migration, /CANDIDATA, NÃO aplicada/);
  assert.match(migration, /^begin;/m);
  assert.match(migration, /^commit;/m);
  assert.match(migration, /pg_advisory_xact_lock/);
});

test('retenção marca expirados e apaga só finalizados antigos e atividade antiga', () => {
  assert.match(migration, /set status = 'expired'/);
  assert.match(migration, /status in \('accepted', 'revoked', 'declined', 'expired'\)/);
  assert.match(migration, /interval '90 days'/);
  assert.match(migration, /interval '365 days'/);
  // Nunca apaga quadros, perfis ou membros.
  assert.doesNotMatch(migration, /delete from public\.(boards|profiles|board_members)/);
  // Lotes limitados e sem travar linhas disputadas.
  assert.match(migration, /for update skip locked/);
  assert.match(migration, /returns table \(\s+invites_expired integer,\s+invites_deleted integer,\s+activity_deleted integer\s+\)/);
});

test('só service_role executa a retenção; app não recebe EXECUTE', () => {
  assert.match(
    migration,
    /revoke all on function public\.cleanup_flowboard_retention\(timestamptz, integer\)\s+from public, anon, authenticated/,
  );
  assert.match(migration, /grant execute on function public\.cleanup_flowboard_retention\(timestamptz, integer\) to service_role/);
  assert.doesNotMatch(migration, /grant execute[^;]*to authenticated/);
  // pg_cron só é usado se já existir; nada é instalado/contratado.
  assert.match(migration, /pg_extension where extname = 'pg_cron'/);
  assert.doesNotMatch(migration, /create extension/i);
});

test('migration 0005 registra pg_cron e agendamento diário executados', () => {
  const schedule = readFileSync(
    new URL('../../supabase/migrations/0005_stage5_retention_schedule.sql', import.meta.url),
    'utf8',
  );
  assert.match(schedule, /create extension if not exists pg_cron with schema pg_catalog/);
  assert.match(schedule, /flowboard-retention-daily/);
  assert.match(schedule, /'17 6 \* \* \*'/);
  assert.match(schedule, /cleanup_flowboard_retention\(now\(\), 1000\)/);
});
