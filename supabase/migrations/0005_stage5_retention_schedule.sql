-- FlowBoard 0005 — agendamento diário da retenção.
-- Autorizada por Souza e executada no Supabase real em 20/12/2026.
-- pg_cron 1.6.4 foi instalado sem plano pago/add-on.
-- Horário: 06:17 UTC = 03:17 America/Sao_Paulo.

begin;

create extension if not exists pg_cron with schema pg_catalog;

do $$
begin
  if exists (
    select 1 from cron.job where jobname = 'flowboard-retention-daily'
  ) then
    perform cron.unschedule('flowboard-retention-daily');
  end if;

  perform cron.schedule(
    'flowboard-retention-daily',
    '17 6 * * *',
    'select * from public.cleanup_flowboard_retention(now(), 1000);'
  );
end
$$;

commit;
