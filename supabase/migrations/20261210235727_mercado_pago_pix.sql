create table public.pix_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  request_key uuid not null,
  provider_id text unique check (provider_id ~ '^[0-9]{1,20}$'),
  mode text not null check (mode in ('sandbox', 'production')),
  status text not null default 'creating' check (status ~ '^[a-z_]{1,40}$'),
  amount_cents integer not null check (amount_cents > 0),
  currency text not null default 'BRL' check (currency = 'BRL'),
  payer_email text not null check (length(payer_email) between 3 and 254),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  provider_updated_at timestamptz,
  unique (organization_id, mode, request_key),
  check (expires_at > created_at)
);

create table public.pix_webhook_events (
  event_key text primary key check (event_key ~ '^[0-9a-f]{64}$'),
  provider_id text not null check (provider_id ~ '^[0-9]{1,20}$'),
  payload jsonb not null,
  payment_id uuid references public.pix_payments on delete set null,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);
create index pix_webhook_events_payment on public.pix_webhook_events(payment_id);

alter table public.pix_payments enable row level security;
alter table public.pix_webhook_events enable row level security;
revoke all on public.pix_payments, public.pix_webhook_events from public, anon, authenticated;
grant select (id, organization_id, status, amount_cents, currency, created_at, expires_at)
  on public.pix_payments to authenticated;
grant select, insert, update on public.pix_payments, public.pix_webhook_events to service_role;
create policy pix_payments_owner on public.pix_payments
  for select to authenticated using (public.is_owner(organization_id));

-- A mesma transação registra o processamento e aplica somente um estado mais recente.
create function public.apply_pix_snapshot(
  p_id uuid, p_provider_id text, p_mode text, p_amount_cents integer, p_status text,
  p_provider_updated_at timestamptz, p_event_key text
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  event_processed_at timestamptz;
  payment public.pix_payments;
begin
  if p_event_key is not null then
    select processed_at into event_processed_at from public.pix_webhook_events
      where event_key = p_event_key and provider_id = p_provider_id for update;
    if not found then raise exception 'Evento PIX inexistente'; end if;
    if event_processed_at is not null then return; end if;
  end if;

  if p_id is not null then
    select * into strict payment from public.pix_payments where id = p_id for update;
    if payment.mode <> p_mode or payment.amount_cents <> p_amount_cents
      or (payment.provider_id is not null and payment.provider_id <> p_provider_id) then
      raise exception 'Pagamento PIX divergente';
    end if;
    if payment.provider_updated_at is null or payment.provider_updated_at < p_provider_updated_at then
      update public.pix_payments
        set provider_id = p_provider_id, status = p_status, provider_updated_at = p_provider_updated_at
        where id = p_id;
    end if;
  end if;

  if p_event_key is not null then
    update public.pix_webhook_events set payment_id = p_id, processed_at = now() where event_key = p_event_key;
  end if;
end;
$$;
revoke all on function public.apply_pix_snapshot(uuid, text, text, integer, text, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.apply_pix_snapshot(uuid, text, text, integer, text, timestamptz, text)
  to service_role;
