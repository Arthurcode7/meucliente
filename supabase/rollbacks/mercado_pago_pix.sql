-- Exportar os registros antes de reverter uma instalação que já recebeu pagamentos.
begin;
drop function public.apply_pix_snapshot(uuid, text, text, integer, text, timestamptz, text);
drop table public.pix_webhook_events;
drop table public.pix_payments;
commit;
