-- FlowBoard — Etapa 5: retenção automática (CANDIDATA, NÃO aplicada)
--
-- Estado: desenhada e testada em Postgres descartável (PGlite) sobre
-- fixture pós-0002/0003. NÃO aplicada ao Supabase real; aplicar exige
-- autorização específica de Souza, como nas migrations anteriores.
--
-- Prazos (proposta conservadora de docs/RETENCAO-E-ELIMINACAO.md,
-- a confirmar antes de qualquer abertura pública):
--   1) convite 'pending' vencido vira 'expired' (não apaga de imediato);
--   2) convite finalizado (accepted/revoked/declined/expired) é apagado
--      90 dias depois do fim (janela curta de auditoria);
--   3) atividade com mais de 365 dias é apagada.
-- Nada aqui apaga quadros, perfis, membros ou convites pendentes válidos.
--
-- Segurança: a função só pode ser executada por service_role (cron do
-- servidor). authenticated/anon/PUBLIC não recebem EXECUTE. Cada chamada
-- processa no máximo p_batch linhas por categoria (padrão 1000) para não
-- travar tabelas; o cron diário drena o restante. Idempotente: rodar de
-- novo sem dados vencidos retorna contagens zero.

begin;

select pg_advisory_xact_lock(hashtextextended('flowboard:0004_stage5_retention_candidate', 0));
set local lock_timeout = '15s';
set local search_path = public, extensions, pg_temp;

create or replace function public.cleanup_flowboard_retention(
  p_now timestamptz default now(),
  p_batch integer default 1000
)
returns table (
  invites_expired integer,
  invites_deleted integer,
  activity_deleted integer
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_batch integer := least(greatest(coalesce(p_batch, 1000), 1), 10000);
  v_now timestamptz := coalesce(p_now, now());
begin
  -- 1) Pendentes vencidos viram 'expired' (guard permite pending->expired).
  with alvo as (
    select i.id
    from public.board_invites i
    where i.status = 'pending'
      and i.expires_at <= v_now
    order by i.expires_at
    limit v_batch
    for update skip locked
  ), marcados as (
    update public.board_invites i
    set status = 'expired'
    from alvo
    where i.id = alvo.id
    returning i.id
  )
  select count(*)::integer into invites_expired from marcados;

  -- 2) Finalizados há mais de 90 dias são apagados. O fim é o timestamp
  --    terminal quando existe; para 'expired', o próprio expires_at.
  with alvo as (
    select i.id
    from public.board_invites i
    where i.status in ('accepted', 'revoked', 'declined', 'expired')
      and coalesce(i.revoked_at, i.declined_at, i.accepted_at, i.expires_at)
          < v_now - interval '90 days'
    order by coalesce(i.revoked_at, i.declined_at, i.accepted_at, i.expires_at)
    limit v_batch
    for update skip locked
  ), apagados as (
    delete from public.board_invites i
    using alvo
    where i.id = alvo.id
    returning i.id
  )
  select count(*)::integer into invites_deleted from apagados;

  -- 3) Atividades com mais de 365 dias são apagadas.
  with alvo as (
    select a.id
    from public.activity_log a
    where a.created_at < v_now - interval '365 days'
    order by a.created_at
    limit v_batch
    for update skip locked
  ), apagadas as (
    delete from public.activity_log a
    using alvo
    where a.id = alvo.id
    returning a.id
  )
  select count(*)::integer into activity_deleted from apagadas;

  return next;
end;
$$;

-- Só o servidor (service_role/cron) executa; nunca o app.
revoke all on function public.cleanup_flowboard_retention(timestamptz, integer)
  from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.cleanup_flowboard_retention(timestamptz, integer) to service_role';
  end if;
end;
$$;

-- Agendamento diário somente se pg_cron já estiver instalado no projeto;
-- sem a extensão, nada é criado e a função fica disponível para chamada
-- manual do servidor. Não instalamos extensão nem contratamos nada aqui.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'flowboard-retention-daily') then
      perform cron.unschedule('flowboard-retention-daily');
    end if;
    perform cron.schedule(
      'flowboard-retention-daily',
      '17 3 * * *',
      $job$select * from public.cleanup_flowboard_retention()$job$
    );
  else
    raise notice 'FlowBoard 0004: pg_cron ausente; retenção não agendada automaticamente.';
  end if;
end;
$$;

commit;

-- Verificações pós-aplicação (somente comentários; não executadas aqui):
-- select has_function_privilege('authenticated',
--   'public.cleanup_flowboard_retention(timestamptz, integer)', 'execute');
--   -- esperado: false
-- select has_function_privilege('anon',
--   'public.cleanup_flowboard_retention(timestamptz, integer)', 'execute');
--   -- esperado: false
-- select * from public.cleanup_flowboard_retention();
--   -- esperado: contagens do expurgo; segunda chamada tende a zero
