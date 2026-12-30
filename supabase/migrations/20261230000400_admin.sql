-- A identidade é provisionada por UUID fora do aplicativo, nunca pelo perfil editável.
create table public.platform_admins(user_id uuid primary key references auth.users on delete cascade);
create unique index platform_single_owner on public.platform_admins ((true));
create table public.admin_controls(
 organization_id uuid primary key references public.organizations on delete cascade,
 note text not null default '' check(length(note)<=2000),
 blocked_at timestamptz, cancelled_at timestamptz, delete_at timestamptz,
 deleted_at timestamptz, defer_until timestamptz
);
create table public.admin_audit(
 id uuid primary key default gen_random_uuid(), organization_id uuid, actor uuid,
 action text not null, before_state jsonb, after_state jsonb, reason text,
 happened timestamptz not null default clock_timestamp()
);
create index admin_org_time on public.admin_audit(organization_id,happened desc);
create index admin_time on public.admin_audit(happened desc);
create unique index admin_once on public.admin_audit(organization_id,action,happened) where actor is null;
alter table public.platform_admins enable row level security;
alter table public.admin_controls enable row level security;
alter table public.admin_audit enable row level security;
revoke all on public.platform_admins,public.admin_controls,public.admin_audit from public,anon,authenticated,service_role;

create function public.is_super_admin() returns boolean language sql stable security definer set search_path='' as $$
 select public.session_allowed() and exists(select from public.platform_admins where user_id=auth.uid())
$$;
revoke all on function public.is_super_admin() from public,anon;
grant execute on function public.is_super_admin() to authenticated;

create function public.admin_status(org uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.subscriptions; c public.admin_controls; b timestamptz; d timestamptz; st text;
begin
 select * into s from public.subscriptions where organization_id=org;
 if not found then return null;end if;
 select * into c from public.admin_controls where organization_id=org;
 b:=coalesce(c.blocked_at,case when s.status='active' and s.paid_until+interval '3 days'<=now() then s.paid_until+interval '3 days' end);
 d:=coalesce(c.delete_at,case when b+interval '30 days'<=now() and coalesce(c.defer_until<=now(),true)
   then greatest(b+interval '30 days',c.defer_until)+interval '7 days' end);
 st:=case when c.deleted_at is not null then 'deleted' when d is not null then 'scheduled'
  when c.cancelled_at is not null then 'cancelled' when b is not null then 'blocked'
  when s.status='beta' or (s.status='active' and s.plan='basic' and s.paid_until is null) then 'test'
  when s.status<>'active' or s.paid_until is null then 'pending'
  when s.paid_until<=now() then 'grace'
  when exists(select from public.pix_payments p where p.organization_id=org and p.mode='production'
    and p.status='approved' and p.activated_at is not null and p.reversed_at is null and p.coverage_end>now() and p.plan_id=s.plan)
    then 'paid' else 'manual' end;
 return jsonb_build_object('status',st,'plan',s.plan,'due',s.paid_until,'blocked_at',b,'delete_at',d,'note',coalesce(c.note,''));
end $$;
revoke all on function public.admin_status(uuid) from public,anon,authenticated,service_role;
create function public.access_state(org uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_member(org) then raise insufficient_privilege;end if;
 return public.admin_status(org)-'note';
end $$;
revoke all on function public.access_state(uuid) from public,anon;
grant execute on function public.access_state(uuid) to authenticated;

-- O relógio do banco controla o acesso mesmo quando ninguém abriu o painel.
create or replace function public.paid_access(org uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.subscriptions s left join public.admin_controls c using(organization_id)
 where s.organization_id=org and c.blocked_at is null and c.cancelled_at is null and c.deleted_at is null and c.delete_at is null
 and ((s.plan='basic' and s.status in ('beta','active') and s.paid_until is null)
   or (s.status='active' and s.paid_until+interval '3 days'>now())))
$$;
create function public.can_view_workspace(org uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.is_member(org) and exists(select from public.subscriptions s left join public.admin_controls c using(organization_id)
 where s.organization_id=org and c.blocked_at is null and c.cancelled_at is null and c.deleted_at is null and c.delete_at is null
 and (s.status<>'active' or s.paid_until is null or s.paid_until+interval '3 days'>now()))
$$;
revoke all on function public.can_view_workspace(uuid) from public,anon;
grant execute on function public.can_view_workspace(uuid) to authenticated;
do $$ declare t text;begin
 foreach t in array array['customers','interactions','tags','customer_tags','custom_field_values','custom_field_definitions'] loop
 execute format('create policy workspace_status on public.%I as restrictive for all to authenticated
 using (public.can_view_workspace(organization_id)) with check(public.can_view_workspace(organization_id))',t);
 end loop;
end $$;
-- A função existente valida is_owner e filtra cada relação pela empresa, inclusive no bloqueio.
alter function public.export_customers(uuid) security definer;
revoke all on function public.export_customers(uuid) from public,anon,service_role;

-- A camada de serviço atende o portador de um link já enviado; a interface
-- interna exige acesso vigente da empresa inclusive em consultas e revogações.
alter function public.quote_command(text,uuid,uuid,jsonb) rename to quote_command_limits;
revoke all on function public.quote_command_limits(text,uuid,uuid,jsonb) from public,anon,authenticated,service_role;
create function public.quote_command(a text,org uuid,actor_id uuid,p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if a not in ('read','approve','refuse') then
  perform pg_advisory_xact_lock_shared(hashtextextended(org::text,1));
  if not public.paid_access(org) and public.admin_status(org)->>'status' in ('blocked','deleted','scheduled','cancelled')
   then return '{"error":"denied"}';end if;
 end if;
 return public.quote_command_limits(a,org,actor_id,p);
end $$;
revoke all on function public.quote_command(text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.quote_command(text,uuid,uuid,jsonb) to service_role;
alter function public.team_command(text,jsonb) rename to team_command_core;
revoke all on function public.team_command_core(text,jsonb) from public,anon,authenticated,service_role;
create function public.team_command(action text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare org uuid:=(payload->>'org')::uuid;
begin
 -- O ingresso por convite resolve a empresa na função original e checa paid_access sob trava.
 if action<>'join' then
  if not public.is_owner(org) then raise insufficient_privilege;end if;
  perform pg_advisory_xact_lock(hashtextextended(org::text,1));
  if not public.can_view_workspace(org) then raise insufficient_privilege;end if;
 end if;
 return public.team_command_core(action,payload);
end $$;
revoke all on function public.team_command(text,jsonb) from public,anon;
grant execute on function public.team_command(text,jsonb) to authenticated;

-- As transições automáticas ficam datadas no instante do vencimento, não no da consulta.
create function public.admin_tick_one(org uuid) returns void language plpgsql security definer set search_path='' as $$
declare x jsonb:=public.admin_status(org); due timestamptz:=(x->>'due')::timestamptz;
 b timestamptz:=(x->>'blocked_at')::timestamptz; d timestamptz:=(x->>'delete_at')::timestamptz;
begin
 if x->>'status' not in ('grace','blocked','scheduled') then return;end if;
 if not exists(select from public.admin_controls where organization_id=org and (blocked_at is not null or delete_at is not null))
 and due<=now() then
 insert into public.admin_audit(organization_id,action,happened,before_state,after_state) values
 (org,'grace',due,jsonb_build_object('due',due),jsonb_build_object('status','grace','due',due)) on conflict do nothing;
 if b is not null then
 insert into public.admin_audit(organization_id,action,happened,before_state,after_state) values
 (org,'blocked',b,'{"status":"grace"}',jsonb_build_object('status','blocked','blocked_at',b)) on conflict do nothing;
 end if;end if;
 if d is not null and not exists(select from public.admin_controls where organization_id=org and delete_at is not null) then
 insert into public.admin_audit(organization_id,action,happened,before_state,after_state) values
 (org,'scheduled',d-interval '7 days','{"status":"blocked"}',jsonb_build_object('status','scheduled','delete_at',d)) on conflict do nothing;
 end if;
end $$;
create function public.admin_tick() returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_super_admin() then raise insufficient_privilege;end if;
 perform public.admin_tick_one(s.organization_id) from public.subscriptions s left join public.admin_controls c using(organization_id)
 where (s.status='active' and s.paid_until<=now()) or c.blocked_at is not null;
end $$;
revoke all on function public.admin_tick_one(uuid),public.admin_tick() from public,anon,authenticated,service_role;

create function public.admin_action(org uuid,action text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare old_state jsonb; new_state jsonb; why text; n int; offer text; expiry timestamptz; s public.subscriptions;
begin
 if not public.is_super_admin() then raise insufficient_privilege;end if;
 if org is null or jsonb_typeof(payload) is distinct from 'object' then raise exception 'Confira os dados.';end if;
 why:=nullif(trim(payload->>'reason'),'');
 if (action<>'note' and why is null) or length(why)>500 then raise exception 'Informe o motivo em até 500 caracteres.';end if;
 perform pg_advisory_xact_lock(hashtextextended(org::text,1));
 select * into strict s from public.subscriptions where organization_id=org for update;
 if action in ('block','schedule','cancel','delete') and exists(select from public.organizations where id=org and owner_id=auth.uid())
 then raise exception 'Não bloqueie a empresa da administração.';end if;
 perform public.admin_tick_one(org);
 old_state:=public.admin_status(org);
 if old_state->>'status'='deleted' and action not in ('restore','note') then raise exception 'Restaure a empresa primeiro.';end if;
 insert into public.admin_controls(organization_id) values(org) on conflict do nothing;
 offer:=case when s.plan='basic' then 'individual' else s.plan end;
 if action in ('extend','schedule') then
  n:=(payload->>'days')::int;
  if n is null or n not between 1 and 3650 then raise exception 'Escolha de 1 a 3650 dias.';end if;
 end if;
 case action
 when 'note' then
  if length(payload->>'note')>2000 or payload->>'note' is null then raise exception 'Use até 2000 caracteres.';end if;
  update public.admin_controls set note=payload->>'note' where organization_id=org;
 when 'block' then
  update public.admin_controls set blocked_at=coalesce(blocked_at,now()),cancelled_at=null where organization_id=org;
 when 'unblock' then
  if old_state->>'status'<>'blocked' then raise exception 'A empresa não está bloqueada.';end if;
  update public.admin_controls set blocked_at=null,defer_until=null where organization_id=org;
  if not public.paid_access(org) then raise exception 'Use Estender prazo para conceder novos dias.';end if;
 when 'schedule' then
  update public.admin_controls set delete_at=now()+n*interval '1 day' where organization_id=org;
 when 'unschedule' then
  if old_state->>'status'<>'scheduled' then raise exception 'Não há exclusão agendada.';end if;
  update public.admin_controls set delete_at=null,defer_until=now()+interval '30 days' where organization_id=org;
 when 'delete' then
  if old_state->>'status'<>'scheduled' or (old_state->>'delete_at')::timestamptz>now() or payload->>'confirm' is distinct from 'EXCLUIR'
   then raise exception 'Aguarde o prazo da exclusão e confirme.';end if;
  update public.admin_controls set deleted_at=now() where organization_id=org;
 when 'restore' then
  if old_state->>'status'<>'deleted' then raise exception 'Empresa não excluída.';end if;
  update public.admin_controls set deleted_at=null,delete_at=null,defer_until=now()+interval '30 days' where organization_id=org;
 when 'cancel' then
  update public.admin_controls set cancelled_at=now(),delete_at=null,blocked_at=null where organization_id=org;
  update public.subscriptions set status='inactive',paid_until=null where organization_id=org;
 when 'plan' then
  offer:=payload->>'plan';
  if not exists(select from public.plan_catalog where id=offer) then raise exception 'Plano inválido.';end if;
  if s.plan='basic' and s.paid_until is null then raise exception 'Libere o período no plano desejado.';end if;
  perform public.apply_plan(org,offer,s.paid_until);
 when 'extend','release' then
  if action='release' then
   offer:=coalesce(payload->>'plan',offer);
   if not exists(select from public.plan_catalog where id=offer) then raise exception 'Plano inválido.';end if;
   expiry:=greatest(now(),s.paid_until)+interval '1 month';
  else expiry:=greatest(now(),s.paid_until)+n*interval '1 day';end if;
  perform public.apply_plan(org,offer,expiry);
  update public.admin_controls set blocked_at=null,delete_at=null,cancelled_at=null,defer_until=null where organization_id=org;
 else raise exception 'Ação inválida.';end case;
 new_state:=public.admin_status(org);
 insert into public.admin_audit(organization_id,actor,action,before_state,after_state,reason)
 values(org,auth.uid(),action,old_state,new_state,why);
 return new_state;
end $$;
revoke all on function public.admin_action(uuid,text,jsonb) from public,anon;
grant execute on function public.admin_action(uuid,text,jsonb) to authenticated;

-- Antes de o gatilho de faturamento trocar a vigência, registre o estado anterior.
create function public.admin_pix_event() returns trigger language plpgsql security definer set search_path='' as $$
declare org uuid:=new.organization_id; prev jsonb;
begin
 if new.mode<>'production' or new.plan_id is null then return new;end if;
 if tg_when='BEFORE' then
  if old.activated_at is null and new.status='approved' or old.reversed_at is null and new.status in ('refunded','charged_back','cancelled') then
   perform pg_advisory_xact_lock(hashtextextended(org::text,1));
   perform public.admin_tick_one(org);
   perform set_config('meucliente.pix_before',public.admin_status(org)::text,true);
  end if;return new;
 end if;
 if new.activated_at is distinct from old.activated_at or new.reversed_at is distinct from old.reversed_at then
  prev:=nullif(current_setting('meucliente.pix_before',true),'')::jsonb;
  if new.activated_at is distinct from old.activated_at then
   update public.admin_controls set blocked_at=null,cancelled_at=null,delete_at=null,defer_until=null
    where organization_id=org and deleted_at is null;
  end if;
  insert into public.admin_audit(organization_id,action,before_state,after_state,reason)
  values(org,case when new.activated_at is distinct from old.activated_at then 'pix_approved' else 'pix_reversed' end,
   prev,public.admin_status(org),new.provider_id);
 end if;return new;
end $$;
revoke all on function public.admin_pix_event() from public,anon,authenticated,service_role;
create trigger admin_before_pix before update of status on public.pix_payments for each row execute function public.admin_pix_event();
create trigger admin_after_pix after update of status on public.pix_payments for each row execute function public.admin_pix_event();
