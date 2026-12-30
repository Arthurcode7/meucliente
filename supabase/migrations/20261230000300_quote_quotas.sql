-- Limites por empresa. NULL indica ausência de cota mensal comercial.
create table public.quote_plan_limits (
 plan_id text primary key references public.plan_catalog(id),
 monthly_quotes int check(monthly_quotes>0),
 monthly_links int check(monthly_links>0),
 photos int not null check(photos between 1 and 5),
 costs boolean not null
);
alter table public.quote_plan_limits enable row level security;
revoke all on public.quote_plan_limits from public,anon,authenticated,service_role;
insert into public.quote_plan_limits values
 ('individual',30,10,3,false),('professional',100,50,5,true),('business',null,null,5,true);

-- As criações e os eventos já são persistidos, inclusive após arquivamento
-- e revogação. Uma revisão do mesmo número não é uma nova venda.
create index quote_month_created on public.quotes(organization_id,created_at) where version=1;
create index quote_month_shared on public.quote_events(organization_id,happened) where action='share';

create function public.internal_quote_usage(org uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 with m as (select date_trunc('month',now() at time zone 'America/Sao_Paulo') start_at),
 bounds as (select start_at at time zone 'America/Sao_Paulo' lo,
   (start_at+interval '1 month') at time zone 'America/Sao_Paulo' hi,
   (start_at+interval '1 month')::date renews from m)
 select jsonb_build_object('plan',l.plan_id,'costs',l.costs,'photoLimit',l.photos,
   'quoteLimit',l.monthly_quotes,'linkLimit',l.monthly_links,'renews',b.renews,
   'quotes',(select count(*) from public.quotes where organization_id=org and version=1 and created_at>=b.lo and created_at<b.hi),
   'links',(select count(*) from public.quote_events where organization_id=org and action='share' and happened>=b.lo and happened<b.hi))
 from public.subscriptions s join public.quote_plan_limits l on
  l.plan_id=case when s.plan='basic' then 'individual' else s.plan end
 cross join bounds b where s.organization_id=org
$$;
revoke all on function public.internal_quote_usage(uuid) from public,anon,authenticated,service_role;

create function public.quote_usage(org uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select case when public.is_member(org) then public.internal_quote_usage(org) end
$$;
revoke all on function public.quote_usage(uuid) from public,anon;
grant execute on function public.quote_usage(uuid) to authenticated;

create or replace function public.workspace_rights(org uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('writable',a.ok,'crm',a.ok and (m.crm or m.role='owner'),
 'quotes',a.ok and (m.quotes or m.role='owner'),
 'links',a.ok and (m.role='owner' or (m.can_share_quotes and s.plan='business')))
 from public.organization_members m join public.subscriptions s using(organization_id)
 cross join (select public.paid_access(org) ok) a
 where m.organization_id=org and m.user_id=auth.uid() and m.removed_at is null and public.is_member(org)
$$;

-- Só a nova entrada pode chamar a implementação original. Seu controle de
-- autoria, assinaturas, revisões, tokens e histórico continua em vigor.
alter function public.quote_command(text,uuid,uuid,jsonb) rename to quote_command_core;
revoke all on function public.quote_command_core(text,uuid,uuid,jsonb) from public,anon,authenticated,service_role;
create function public.quote_command(a text, org uuid, actor_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 limits jsonb;
 result jsonb;
 prior jsonb;
begin
 if a not in ('save','get','share','revoke') then
  return public.quote_command_core(a,org,actor_id,p);
 end if;
 perform pg_advisory_xact_lock_shared(hashtextextended(org::text,1));
 -- Não revelar consumo ou plano por mensagens de erro a terceiros.
 if not exists(select from public.organization_members m where m.organization_id=org
   and m.user_id=actor_id and m.removed_at is null and
   (m.role='owner' or (m.quotes and public.paid_access(org)))) then
  return '{"error":"denied"}';
 end if;
 -- Mesmo lock da numeração. Contagem e gravação pertencem à mesma transação.
 if a in ('save','share') then
  perform pg_advisory_xact_lock(hashtextextended(org::text,43));
 end if;
 limits:=public.internal_quote_usage(org);
 if limits is null then return '{"error":"denied"}'; end if;
 if a in ('share','revoke') and limits->>'plan'<>'business'
    and not exists(select from public.organizations where id=org and owner_id=actor_id)
 then return '{"error":"denied"}'; end if;
 if a='share' and (limits->>'links')::bigint >= (limits->>'linkLimit')::int then
  return '{"error":"quota_links"}';
 end if;
 if a='save' then
  if p ? 'costs' and not (limits->>'costs')::boolean then return '{"error":"quota_costs"}'; end if;
  select doc->'photos' into prior from public.quotes where organization_id=org and id=(p->>'id')::uuid;
  if not found and p->>'source' is null and (limits->>'quotes')::bigint >= (limits->>'quoteLimit')::int then
   return '{"error":"quota_quotes"}';
  end if;
  -- Acima do teto, só permite manter ou reduzir o conjunto já salvo.
  -- EXCEPT ALL trata também a duplicação de uma foto existente.
  if jsonb_array_length(p#>'{doc,photos}')>(limits->>'photoLimit')::int and exists(
    select value->>'digest' from jsonb_array_elements(p#>'{doc,photos}')
    except all
    select value->>'digest' from jsonb_array_elements(prior)
  ) then return '{"error":"quota_photos"}';end if;
 end if;
 result:=public.quote_command_core(a,org,actor_id,p);
 if a='get' and not (limits->>'costs')::boolean then return result-'costs';end if;
 return result;
end $$;
revoke all on function public.quote_command(text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.quote_command(text,uuid,uuid,jsonb) to service_role;
