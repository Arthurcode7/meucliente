-- Os Pix antigos não possuem plano e nunca concedem acesso retroativo.
alter table public.pix_payments
  add column plan_id text references public.plan_catalog(id),
  add column activated_at timestamptz,
  add column coverage_end timestamptz,
  add column reversed_at timestamptz;
create index pix_by_company_time on public.pix_payments(organization_id,mode,created_at desc)
  where plan_id is not null;

-- A trava também é usada ao convidar ou remover funcionários e ao trocar o plano.
create function public.reserve_plan_pix(p_org uuid, p_user uuid, p_mode text, p_key uuid,
  p_plan text, p_email text) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  offer public.plan_catalog;
  sub public.subscriptions;
  invoice public.pix_payments;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_org::text,1));
  if not exists(select from public.organizations where id=p_org and owner_id=p_user)
    then return '{"error":"owner"}'; end if;
  select * into strict sub from public.subscriptions where organization_id=p_org for update;
  select * into strict offer from public.plan_catalog where id=p_plan;
  select * into invoice from public.pix_payments
    where organization_id=p_org and request_key=p_key and mode=p_mode;
  if found then
    if invoice.plan_id is distinct from p_plan then return '{"error":"key"}'; end if;
    return to_jsonb(invoice);
  end if;
  if sub.status='active' and sub.paid_until is null then return '{"error":"legacy"}'; end if;
  if sub.paid_until>now() and sub.plan<>p_plan then return '{"error":"period"}'; end if;
  if public.seats_used(p_org)>offer.seats then return '{"error":"seats"}'; end if;

  select * into invoice from public.pix_payments
    where organization_id=p_org and mode=p_mode and plan_id is not null and expires_at>now()
      and status in ('creating','pending','in_process','authorized')
    order by created_at desc limit 1;
  if found then
    if invoice.plan_id<>p_plan then return '{"error":"pending"}'; end if;
    return to_jsonb(invoice);
  end if;
  if (select count(*) from public.pix_payments where organization_id=p_org and mode=p_mode
      and plan_id is not null and created_at>now()-interval '1 hour')>=6 then return '{"error":"rate"}'; end if;
  insert into public.pix_payments(organization_id,request_key,mode,amount_cents,payer_email,expires_at,plan_id)
    values(p_org,p_key,p_mode,offer.cents,p_email,now()+interval '30 minutes',offer.id)
    returning * into invoice;
  return to_jsonb(invoice);
end $$;
revoke all on function public.reserve_plan_pix(uuid,uuid,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.reserve_plan_pix(uuid,uuid,text,uuid,text,text) to service_role;

-- Chamado na transação de apply_pix_snapshot, após deduplicação e comparação de versão.
-- A validade começa quando o acesso é concedido. Uma renovação conserva o saldo.
create function public.sync_plan_pix() returns trigger language plpgsql security definer set search_path='' as $$
declare
  sub public.subscriptions;
  offer public.plan_catalog;
  receipt record;
  until_at timestamptz;
begin
  if old.plan_id is null or old.mode<>'production' then return new; end if;
  if (new.plan_id,new.organization_id,new.mode,new.currency,new.amount_cents) is distinct from
     (old.plan_id,old.organization_id,old.mode,old.currency,old.amount_cents)
    then raise exception 'Dados comerciais imutáveis'; end if;
  if old.reversed_at is not null then return old; end if;
  if new.status not in ('approved','charged_back','refunded','cancelled') then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.organization_id::text,1));
  select * into strict sub from public.subscriptions where organization_id=new.organization_id for update;
  if new.status='approved' then
    if old.activated_at is not null then return new; end if;
    select * into strict offer from public.plan_catalog where id=new.plan_id;
    if offer.cents<>new.amount_cents or new.provider_id is null or new.currency<>'BRL'
      or new.provider_updated_at is null or public.seats_used(new.organization_id)>offer.seats
      or (sub.status='active' and sub.paid_until is null)
      or (sub.paid_until>now() and sub.plan<>offer.id) then
      raise exception 'Conciliação de plano pendente';
    end if;
    new.activated_at:=now();
    new.coverage_end:=greatest(sub.paid_until,now())+interval '1 month';
    perform public.apply_plan(new.organization_id,offer.id,new.coverage_end);
  else
    new.reversed_at:=now();
    if old.activated_at is null or sub.plan<>old.plan_id or sub.paid_until is null then return new; end if;
    -- Remonte apenas as mensalidades ainda válidas. Um estorno de uma compra
    -- anterior não deve conceder novamente nem apagar um segundo pagamento.
    for receipt in select activated_at from public.pix_payments
      where organization_id=new.organization_id and mode='production' and plan_id=new.plan_id
        and activated_at is not null and reversed_at is null and id<>new.id order by activated_at,id
    loop
      until_at:=greatest(until_at,receipt.activated_at)+interval '1 month';
    end loop;
    perform public.apply_plan(new.organization_id,new.plan_id,case when until_at>now() then until_at end);
  end if;
  return new;
end $$;
revoke all on function public.sync_plan_pix() from public,anon,authenticated;
create trigger sync_subscription before update of status on public.pix_payments
  for each row execute function public.sync_plan_pix();
