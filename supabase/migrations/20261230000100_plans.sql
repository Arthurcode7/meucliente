-- Catálogo de contratação. O plano basic é mantido nos contratos legados.
create table public.plan_catalog(
 id text primary key, name text not null, cents integer unique not null check(cents>0),
 seats integer not null check(seats between 1 and 5), customers integer not null check(customers>0), links boolean not null
);
insert into public.plan_catalog values
 ('individual','Individual',990,1,300,false),
 ('professional','Profissional',1490,3,750,false),
 ('business','Empresarial',1990,5,1500,true);
alter table public.plan_catalog enable row level security;
revoke all on public.plan_catalog from public, anon, authenticated;
grant select on public.plan_catalog to service_role;

alter table public.subscriptions add column paid_until timestamptz,
 alter column plan set default 'individual', alter column status set default 'inactive';
alter table public.organization_members add column crm boolean not null default false,
 add column quotes boolean not null default false, add column removed_at timestamptz;
update public.organization_members set crm=true,quotes=(can_share_quotes or role='owner');
create table public.team_invites(
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
 email text not null check(length(email)<=254), digest bytea unique not null,
 crm boolean not null, quotes boolean not null, links boolean not null,
 expires timestamptz not null default (now()+interval '48 hours')
);
create index seats_pending on public.team_invites(organization_id,expires);
create table public.business_events(
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
 actor uuid, operation text not null, subject uuid, happened timestamptz not null default now()
);
create index business_recent on public.business_events(organization_id,happened desc);
alter table public.team_invites enable row level security;
alter table public.business_events enable row level security;
revoke all on public.team_invites,public.business_events from public,anon,authenticated;

create function public.seats_used(org uuid) returns int language sql stable security definer set search_path='' as $$
 select ((select count(*) from public.organization_members where organization_id=org and removed_at is null)
 +(select count(*) from public.team_invites where organization_id=org and expires>now()))::int
$$;
create function public.paid_access(org uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.subscriptions where organization_id=org and
 ((plan='basic' and status in ('beta','active')) or (status='active' and paid_until>now())))
$$;
revoke all on function public.seats_used(uuid), public.paid_access(uuid) from public,anon,authenticated;
grant execute on function public.seats_used(uuid) to service_role;
create or replace function public.is_owner(org uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.session_allowed() and exists(select from public.organizations where id=org and owner_id=auth.uid())
$$;
create or replace function public.is_member(org uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.session_allowed() and exists(select from public.organization_members where organization_id=org and user_id=auth.uid()
 and removed_at is null and (role='owner' or public.paid_access(org)))
$$;
create function public.apply_plan(p_org uuid,p_plan text,p_until timestamptz) returns void
language plpgsql security definer set search_path='' as $$
declare cat public.plan_catalog;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,1));
 select * into strict cat from public.plan_catalog where id=p_plan;
 if p_until is not null and p_until>now() and public.seats_used(p_org)>cat.seats then
  raise exception 'Libere vagas da equipe antes de trocar o plano.';
 end if;
 update public.subscriptions set plan=cat.id, customer_limit=cat.customers,paid_until=p_until,
 status=case when p_until>now() then 'active' else 'inactive' end where organization_id=p_org;
 if not found then raise exception 'Empresa indisponível'; end if;
 if not cat.links then
  update public.organization_members set can_share_quotes=false where organization_id=p_org and role='member';
  update public.team_invites set links=false where organization_id=p_org;
 end if;
 insert into public.business_events(organization_id,operation) values(p_org,'plan.'||p_plan);
end $$;
revoke all on function public.apply_plan(uuid,text,timestamptz) from public,anon,authenticated,service_role;

create function public.team_command(action text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); org uuid:=(payload->>'org')::uuid; target uuid:=(payload->>'id')::uuid;
 inv public.team_invites; sub public.subscriptions; cat public.plan_catalog;
 addr text:=lower(trim(payload->>'email')); code text; member_name text; seats int;
 c boolean:=coalesce((payload->>'crm')::boolean,false); q boolean:=coalesce((payload->>'quotes')::boolean,false);
 l boolean:=q and coalesce((payload->>'links')::boolean,false);
begin
 if uid is null or not public.session_allowed() then raise exception 'Sessão encerrada' using errcode='42501'; end if;
 if action='join' then
  perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
  select organization_id into org from public.team_invites where digest=sha256(convert_to(payload->>'token','UTF8'));
  if org is null then raise exception 'Convite inválido ou expirado.'; end if;
 elsif not public.is_owner(org) then raise exception 'Acesso negado' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(org::text,1));
 select * into strict sub from public.subscriptions where organization_id=org;
 select * into strict cat from public.plan_catalog where id=case when sub.plan='basic' then 'individual' else sub.plan end;
 seats:=public.seats_used(org);
 if action='list' then
  return jsonb_build_object('plan',cat.id,'seats',cat.seats,'used',seats,'limit',sub.customer_limit,
   'customers',(select count(*) from public.customers where organization_id=org and status='active'),
   'members',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'role',m.role,'name',p.name,'crm',m.crm,'quotes',m.quotes,'links',m.can_share_quotes) order by m.role desc,m.created_at)
   from public.organization_members m left join public.profiles p on p.id=m.user_id where m.organization_id=org and m.removed_at is null),'[]'),
   'invites',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'email',i.email,'expires',i.expires)) from public.team_invites i where i.organization_id=org and i.expires>now()),'[]'),
   'events',coalesce((select jsonb_agg(t) from (select b.operation,b.happened,p.name from public.business_events b left join public.profiles p on p.id=b.actor where b.organization_id=org order by b.happened desc limit 10)t),'[]'));
 end if;
 if action not in ('revoke','remove') and not public.paid_access(org) then raise exception 'Ative ou renove seu plano.'; end if;
 if l and not cat.links then raise exception 'A delegação de links exige o plano Empresarial.'; end if;
 if action='invite' then
  if seats>=cat.seats then raise exception 'Limite de usuários atingido.'; end if;
  if addr is null or length(addr)>254 or addr!~'^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then raise exception 'E-mail inválido.'; end if;
  delete from public.team_invites where organization_id=org and expires<=now();
  if exists(select from public.team_invites where organization_id=org and email=addr)
    or exists(select from public.organization_members m join auth.users u on u.id=m.user_id where m.organization_id=org and lower(u.email)=addr and m.removed_at is null)
  then raise exception 'Já existe um vínculo ou convite para este e-mail.'; end if;
  code:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  insert into public.team_invites(organization_id,email,digest,crm,quotes,links)
   values(org,addr,sha256(convert_to(code,'UTF8')),c,q,l) returning id into target;
 elsif action='join' then
  select * into inv from public.team_invites where organization_id=org and digest=sha256(convert_to(payload->>'token','UTF8')) and expires>clock_timestamp() for update;
  if not found or seats>cat.seats or not exists(select from auth.users where id=uid and email_confirmed_at is not null and lower(email)=inv.email)
   then raise exception 'Convite inválido ou expirado.'; end if;
  if exists(select from public.organization_members where user_id=uid and removed_at is null) then raise exception 'Esta conta já participa de uma empresa.';end if;
  select left(coalesce(nullif(trim(raw_user_meta_data->>'responsible'),''),split_part(email,'@',1)),160) into member_name from auth.users where id=uid;
  insert into public.profiles(id,name) values(uid,member_name) on conflict(id) do nothing;
  insert into public.organization_members(organization_id,user_id,role,crm,quotes,can_share_quotes) values(org,uid,'member',inv.crm,inv.quotes,inv.links and cat.links)
   on conflict(organization_id,user_id) do update set crm=excluded.crm,quotes=excluded.quotes,can_share_quotes=excluded.can_share_quotes,removed_at=null
   returning id into target;
  delete from public.team_invites where id=inv.id;
 elsif action='revoke' then
  delete from public.team_invites where organization_id=org and id=target;
  if not found then raise exception 'Convite inválido ou expirado.';end if;
 elsif action in ('edit','remove') then
  update public.organization_members set crm=c,quotes=q,can_share_quotes=l,removed_at=case when action='remove' then now() end
  where organization_id=org and role='member' and id=target and removed_at is null;
  if not found then raise exception 'Funcionário indisponível.';end if;
 else raise exception 'Ação inválida'; end if;
 insert into public.business_events(organization_id,actor,operation,subject) values(org,uid,action,target);
 return jsonb_build_object('token',code,'org',org);
end $$;
revoke all on function public.team_command(text,jsonb) from public,anon;
grant execute on function public.team_command(text,jsonb) to authenticated;

-- Aplica também às escritas de save_customer, que é SECURITY DEFINER.
create function public.check_crm_write() returns trigger language plpgsql security definer set search_path='' as $$
declare org uuid:=case when tg_op='DELETE' then old.organization_id else new.organization_id end;
begin
 if tg_op='DELETE' and pg_trigger_depth()>1 then return old;end if;
 perform pg_advisory_xact_lock(hashtextextended(org::text,1));
 if tg_op='DELETE' and not public.is_owner(org) then raise exception 'Acesso negado' using errcode='42501';end if;
 if tg_op='UPDATE' and new.organization_id<>old.organization_id then raise insufficient_privilege;end if;
 if not public.session_allowed() or not exists(select from public.organization_members
  where user_id=auth.uid() and organization_id=org and removed_at is null and (role='owner' or crm))
  then raise exception 'Acesso negado' using errcode='42501'; end if;
 if not public.paid_access(org) and not (tg_op='DELETE' and public.is_owner(org)) then raise exception 'Ative ou renove seu plano.';end if;
 insert into public.business_events(organization_id,actor,operation,subject)
 values(org,auth.uid(),tg_table_name||'.'||lower(tg_op),case when tg_op='DELETE' then old.id else new.id end);
 if tg_op='DELETE' then return old;end if;
 return new;
end $$;
revoke all on function public.check_crm_write() from public,anon,authenticated;
create trigger check_crm before insert or update or delete on public.customers for each row execute function public.check_crm_write();
create trigger check_crm before insert or update or delete on public.interactions for each row execute function public.check_crm_write();
create trigger check_crm before insert or update or delete on public.tags for each row execute function public.check_crm_write();

-- Impede que uma sessão encerrada ou usuário já associado crie outra organização.
create function public.check_new_owner() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not public.session_allowed() or new.owner_id is distinct from auth.uid() or exists(select from public.organization_members
 where user_id=new.owner_id and removed_at is null) then raise insufficient_privilege;end if;
 return new;
end $$;
revoke all on function public.check_new_owner() from public,anon,authenticated;
create trigger check_owner before insert on public.organizations for each row execute function public.check_new_owner();

create or replace function public.delete_account(p_confirmation text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.session_allowed() or p_confirmation is distinct from 'EXCLUIR' then raise exception 'Confirmação inválida';end if;
 delete from auth.users where id=auth.uid();
end $$;

create function public.workspace_rights(org uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('writable',a.ok,'crm',a.ok and (m.crm or m.role='owner'),
 'quotes',a.ok and (m.quotes or m.role='owner'),
 'links',a.ok and (m.role='owner' or (m.can_share_quotes and s.plan in ('business','basic'))))
 from public.organization_members m join public.subscriptions s using(organization_id)
 cross join (select public.paid_access(org) ok) a
 where m.organization_id=org and m.user_id=auth.uid() and m.removed_at is null and public.is_member(org)
$$;
revoke all on function public.workspace_rights(uuid) from public,anon;
grant execute on function public.workspace_rights(uuid) to authenticated;

create function public.team_suspended() returns boolean language sql stable security definer set search_path='' as $$
 select public.session_allowed() and exists(select from public.organization_members m where m.user_id=auth.uid()
  and m.removed_at is null and m.role='member' and not public.paid_access(m.organization_id))
$$;
revoke all on function public.team_suspended() from public,anon;
grant execute on function public.team_suspended() to authenticated;
