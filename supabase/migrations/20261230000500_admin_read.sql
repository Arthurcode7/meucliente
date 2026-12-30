-- Contatos declarados voluntariamente pelo responsável, sem geolocalização.
alter table public.organizations add column city text check(length(city)<=100),
 add column district text check(length(district)<=100), add column uf text check(uf ~ '^[A-Z]{2}$');
create function public.set_business_location(org uuid,city text,district text,uf text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if public.is_owner(org) is not true then raise insufficient_privilege;end if;
 if nullif(trim(uf),'') is not null and upper(trim(uf)) <> all(
  string_to_array('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO',' '))
  then raise exception 'Informe a sigla do estado.';end if;
 update public.organizations set city=nullif(trim($2),''),district=nullif(trim($3),''),uf=upper(nullif(trim($4),''))
 where id=org and owner_id=auth.uid();
end $$;
revoke all on function public.set_business_location(uuid,text,text,text) from public,anon;
grant execute on function public.set_business_location(uuid,text,text,text) to authenticated;

-- As visões não são expostas na API. Os filtros são aplicados após verificar a sessão.
create schema mc_admin_read;
revoke all on schema mc_admin_read from public,anon,authenticated,service_role;
create index pix_admin_recent on public.pix_payments(organization_id,activated_at desc)
 where mode='production' and status='approved';
create view mc_admin_read.payments as
 select p.id,o.id org,o.name,r.name as owner,p.plan_id plan,p.amount_cents cents,
 p.provider_id,p.created_at,p.activated_at paid_at,p.expires_at,p.coverage_end,p.status provider_status,
 case when p.status in ('refunded','charged_back') or p.reversed_at is not null then 'refunded'
 when p.status='approved' and p.activated_at is not null then 'paid'
 when p.status in ('rejected','cancelled','canceled','failed') then 'cancelled'
 when p.status='expired' or (p.status<>'approved' and p.expires_at<=now()) then 'expired'
 else 'pending' end status
 from public.pix_payments p join public.organizations o on p.organization_id=o.id
 left join public.profiles r on r.id=o.owner_id where p.mode='production';

create view mc_admin_read.companies as
 select o.id,o.name,r.name as owner,u.email,o.phone,o.segment,o.city,o.district,o.uf,
 c.id plan,c.cents,b.v->>'status' status,(b.v->>'due')::timestamptz due,
 (b.v->>'blocked_at')::timestamptz blocked_at,(b.v->>'delete_at')::timestamptz delete_at,
 o.created_at,(select max((to_jsonb(au)->>'last_sign_in_at')::timestamptz)
  from public.organization_members m join auth.users au on m.user_id=au.id
  where m.organization_id=o.id and m.removed_at is null) last_login,
 paid.paid_at last_paid,paid.cents last_cents,c.seats,public.seats_used(o.id) users,
 (select count(*) from public.customers where organization_id=o.id and status='active') customers,
 s.customer_limit,(q.v->>'quotes')::bigint quotes,(q.v->>'quoteLimit')::int quote_limit,
 (q.v->>'links')::bigint links,(q.v->>'linkLimit')::int link_limit
 from public.organizations o join auth.users u on o.owner_id=u.id
 left join public.profiles r on o.owner_id=r.id join public.subscriptions s on s.organization_id=o.id
 join public.plan_catalog c on c.id=case when s.plan='basic' then 'individual' else s.plan end
 cross join lateral (select public.admin_status(o.id) v offset 0) b
 cross join lateral (select public.internal_quote_usage(o.id) v offset 0) q
 left join lateral (select p.paid_at,p.cents from mc_admin_read.payments p where p.org=o.id
  and p.status='paid' order by p.paid_at desc limit 1) paid on true;

create view mc_admin_read.events as
 select a.id,a.organization_id org,o.name,coalesce(p.name,a.actor::text,'Sistema') actor,
 a.action,a.before_state,a.after_state,a.reason,a.happened
 from public.admin_audit a left join public.organizations o on a.organization_id=o.id
 left join public.profiles p on p.id=a.actor;
create view mc_admin_read.alerts as
 select c.id org,c.name,a.label,a.dt as date from mc_admin_read.companies c
 cross join lateral (values
 (case when c.status in ('paid','manual') and c.due::date=current_date then 'Vence hoje'
       when c.status in ('paid','manual') and c.due::date=current_date+1 then 'Vence amanhã'
       when c.status='grace' then 'Atrasada em tolerância' end,c.due),
 (case when c.status in ('scheduled','blocked') then case
       when c.blocked_at<=now()-interval '30 days' then 'Bloqueada há 30 dias ou mais'
       when c.blocked_at<=now()-interval '15 days' then 'Bloqueada há 15 dias ou mais'
       when c.blocked_at<=now()-interval '7 days' then 'Bloqueada há 7 dias ou mais'
       else 'Bloqueada' end end,c.blocked_at),
 (case when c.status='scheduled' then 'Exclusão agendada' end,c.delete_at),
 (case when c.status='paid' and coalesce(c.last_login,c.created_at)<now()-interval '10 days'
       then 'Pagante sem acesso há mais de 10 dias' end,coalesce(c.last_login,c.created_at)),
 (case when c.last_paid>=now()-interval '24 hours' then 'Pagamento confirmado' end,c.last_paid)
 ) a(label,dt) where a.label is not null
 union all select p.org,p.name,'Pagamento aprovado sem ativação',p.created_at
 from mc_admin_read.payments p where p.provider_status='approved' and p.paid_at is null;
revoke all on all tables in schema mc_admin_read from public,anon,authenticated,service_role;

create function public.admin_read(section text,filters jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' set timezone='America/Sao_Paulo' as $$
declare
 target uuid; term text; plan_filter text; state_filter text; pos int;
 result jsonb; start_month timestamptz:=date_trunc('month',now());
begin
 if public.is_super_admin() is not true then raise insufficient_privilege using message='Acesso restrito.';end if;
 if section in ('dashboard','audit') then perform public.admin_tick();end if;
 target:=nullif(filters->>'org','')::uuid;
 term:=lower(left(trim(coalesce(filters->>'q','')),180));
 plan_filter:=nullif(filters->>'plan','');state_filter:=nullif(filters->>'status','');
 pos:=greatest(0,(filters->>'offset')::int);
 if section='dashboard' then
  with periods as (select generate_series(start_month-interval '5 months',start_month,interval '1 month') m),
  stats as (select m,to_char(m,'YYYY-MM') as month,
   (select count(*) from public.organizations where created_at>=m and created_at<m+interval '1 month') signups,
   (select coalesce(sum(cents),0) from mc_admin_read.payments where status='paid'
    and paid_at>=m and paid_at<m+interval '1 month') revenue from periods)
  select jsonb_build_object('total',count(*),'paid',count(*) filter(where status='paid'),
   'test',count(*) filter(where status='test'),'manual',count(*) filter(where status='manual'),
   'pending',count(*) filter(where status='pending'),'grace',count(*) filter(where status='grace'),
   'blocked',count(*) filter(where status='blocked'),'cancelled',count(*) filter(where status='cancelled'),
   'scheduled',count(*) filter(where status='scheduled'),
   'individual',count(*) filter(where plan='individual'),'professional',count(*) filter(where plan='professional'),
   'business',count(*) filter(where plan='business'),'new7',count(*) filter(where created_at>=now()-interval '7 days'),
   'new30',count(*) filter(where created_at>=now()-interval '30 days'),
   'soon',count(*) filter(where due between now() and now()+interval '7 days' and status in ('paid','manual')),
   'mrr',coalesce(sum(c.cents) filter(where c.status='paid' and exists(
      select from mc_admin_read.payments p where p.org=c.id and p.plan=c.plan
      and p.status='paid' and p.coverage_end>now())),0),
   'revenue',(select revenue from stats where m=start_month),
   'previous',(select revenue from stats where m=start_month-interval '1 month'),
   'months',(select jsonb_agg(to_jsonb(stats)-'m' order by m) from stats),
   'alerts',coalesce((select jsonb_agg(a) from (select * from mc_admin_read.alerts order by date desc limit 10)a),'[]'))
  into result from mc_admin_read.companies c where status<>'deleted';
 elsif section in ('companies','export') then
  with selected as (select * from mc_admin_read.companies c
   where (state_filter is null or c.status=state_filter) and (plan_filter is null or c.plan=plan_filter)
    and (nullif(filters->>'segment','') is null or lower(c.segment)=lower(filters->>'segment'))
    and strpos(lower(coalesce(c.city,'')),lower(trim(coalesce(filters->>'city',''))))>0
    and (not coalesce((filters->>'soon')::boolean,false) or
      (c.due between now() and now()+interval '7 days' and c.status in ('paid','manual')))
    and strpos(lower(concat_ws(' ',c.name,c.owner,c.email,c.phone)),term)>0)
  select jsonb_build_object('total',(select count(*) from selected),'rows',coalesce(jsonb_agg(t),'[]'))
  into result from (select * from selected order by created_at desc,id limit
    case when section='export' then 500 else 25 end offset pos)t;
  if section='export' then
   insert into public.admin_audit(actor,action,after_state) values(auth.uid(),'export',
    jsonb_build_object('offset',pos,'count',jsonb_array_length(result->'rows')));
  end if;
 elsif section='detail' then
  select jsonb_build_object('company',c,'note',public.admin_status(c.id)->>'note',
   'members',coalesce((select jsonb_agg(jsonb_build_object('name',r.name,'email',u.email,'role',m.role,
    'crm',m.crm or m.role='owner','quotes',m.quotes or m.role='owner','links',m.role='owner' or
      (m.can_share_quotes and c.plan='business'))) from public.organization_members m
    join auth.users u on u.id=m.user_id left join public.profiles r on r.id=m.user_id
    where m.organization_id=c.id and m.removed_at is null),'[]'),
   'payments',coalesce((select jsonb_agg(p order by p.created_at desc) from mc_admin_read.payments p where p.org=c.id),'[]'),
   'events',coalesce((select jsonb_agg(e order by e.happened desc) from mc_admin_read.events e where e.org=c.id),'[]'),
   'customers_total',(select count(*) from public.customers where organization_id=c.id),
   'quotes_total',(select count(*) from public.quotes where organization_id=c.id and version=1),
   'links_total',(select count(*) from public.quote_events where organization_id=c.id and action='share'),
   'last_activity',greatest(c.last_login,(select max(happened) from public.quote_events where organization_id=c.id),
    (select max(happened) from public.business_events where organization_id=c.id)))
   into result from mc_admin_read.companies c where c.id=target;
 elsif section='payments' then
  with selected as (select * from mc_admin_read.payments p
    where (state_filter is null or p.status=state_filter) and (plan_filter is null or p.plan=plan_filter)
    and coalesce(p.paid_at,p.created_at)>=coalesce(nullif(filters->>'from','')::date,'-infinity'::date)
    and coalesce(p.paid_at,p.created_at)<coalesce(nullif(filters->>'to','')::date+1,'infinity'::date)
    and strpos(lower(concat_ws(' ',p.name,p.owner,p.provider_id)),term)>0)
  select jsonb_build_object('total',(select count(*) from selected),
   'received',(select coalesce(sum(cents),0) from selected where status='paid'),
   'rows',coalesce(jsonb_agg(t),'[]')) into result from
   (select * from selected order by created_at desc,id limit 25 offset pos)t;
 elsif section='alerts' then
  with selected as (select * from mc_admin_read.alerts)
  select jsonb_build_object('total',(select count(*) from selected),'rows',coalesce(jsonb_agg(t),'[]'))
  into result from (select * from selected order by date desc,org,label limit 25 offset pos)t;
 elsif section='audit' then
  with selected as (select * from mc_admin_read.events where (target is null or org=target)
   and strpos(lower(concat_ws(' ',name,actor,action,reason)),term)>0)
  select jsonb_build_object('total',(select count(*) from selected),'rows',coalesce(jsonb_agg(t),'[]'))
  into result from (select * from selected order by happened desc,id limit 25 offset pos)t;
 else raise exception 'Consulta indisponível.';end if;
 return result;
end $$;
revoke all on function public.admin_read(text,jsonb) from public,anon,service_role;
grant execute on function public.admin_read(text,jsonb) to authenticated;
