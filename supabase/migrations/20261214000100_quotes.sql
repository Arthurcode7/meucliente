-- Cada linha é uma versão. Só rascunhos aceitam gravação do conteúdo.
create table public.quotes (
 id uuid primary key, organization_id uuid not null references public.organizations on delete cascade,
 customer_id uuid, number text not null, version integer not null check(version>0),
 revision integer not null default 1, state text not null default 'draft' check(state in ('draft','pending','approved','refused','cancelled')),
 archived boolean not null default false, issued date not null, valid date,
 total bigint not null check(total between 0 and 9000000000000),
 doc jsonb not null, decision jsonb, fingerprint text,
 token_hash text unique, expires timestamptz,
 created_at timestamptz default now(), updated_at timestamptz default now(),
 foreign key(organization_id,customer_id) references public.customers(organization_id,id) on delete set null (customer_id),
 unique(organization_id,number,version),unique(organization_id,id)
);
create index quotes_recent on public.quotes(organization_id,archived,issued desc);
create index quotes_customer on public.quotes(organization_id,customer_id);
create table public.quote_files(
 organization_id uuid not null, quote_id uuid not null, slot integer not null,
 data bytea not null check(octet_length(data)<=245760), primary key(quote_id,slot),
 foreign key(organization_id,quote_id) references public.quotes(organization_id,id) on delete cascade
);
create table public.quote_events(
 id uuid primary key default gen_random_uuid(), organization_id uuid not null,quote_id uuid not null,
 action text not null, actor uuid, happened timestamptz not null default now(),
 foreign key(organization_id,quote_id) references public.quotes(organization_id,id) on delete cascade
);
create index quote_history on public.quote_events(quote_id,happened);
create index quote_mail_rate on public.quote_events(organization_id,happened) where action='notify';
create table public.quote_settings(
 organization_id uuid primary key references public.organizations on delete cascade, preferences jsonb not null, logo bytea
);
create table public.quote_recovery_keys(
 organization_id uuid primary key references public.organizations on delete cascade,
 secret text not null default (gen_random_uuid()::text || gen_random_uuid()::text)
);
create table public.quote_limits(bucket text primary key, hits int not null, started timestamptz not null);
do $$ declare tab text;
begin
 foreach tab in array array['quotes','quote_files','quote_events','quote_settings','quote_limits','quote_recovery_keys'] loop
  execute format('alter table public.%I enable row level security',tab);
  execute format('revoke all on public.%I from anon,authenticated,public',tab);
  if tab not in ('quote_limits','quote_recovery_keys') then
   execute format('create policy owner_read on public.%I for select to authenticated using(public.is_owner(organization_id))',tab);
  end if;
 end loop;
end $$;
-- Nenhum acesso direto pelo navegador. Só o endpoint autenticado executa a função.
create function public.quote_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if old.state<>'draft' and (new.doc,new.total,new.number,new.version,new.valid,new.issued,new.organization_id)
 is distinct from (old.doc,old.total,old.number,old.version,old.valid,old.issued,old.organization_id)
 or old.state in ('approved','refused','cancelled') and (new.state,new.decision,new.fingerprint) is distinct from (old.state,old.decision,old.fingerprint)
 then raise exception 'locked'; end if;
 return new;
end $$;
create trigger protect_quote before update on public.quotes for each row execute function public.quote_guard();

create function public.quote_command(a text, org uuid, actor_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 q public.quotes; src public.quotes; target uuid:=(p->>'id')::uuid;
 d jsonb:=p->'doc'; item jsonb; n int; answer jsonb; yr text; remote boolean:=a in ('read','approve','refuse');
 today date:=(now() at time zone 'America/Sao_Paulo')::date;
begin
 if remote then
  insert into public.quote_limits values(p->>'bucket',1,now())
  on conflict(bucket) do update set hits=case when quote_limits.started<now()-interval '1 minute' then 1 else quote_limits.hits+1 end,
  started=case when quote_limits.started<now()-interval '1 minute' then now() else quote_limits.started end returning hits into n;
  if n>35 then return '{"error":"rate"}'; end if;
  if random()<0.01 then delete from public.quote_limits where started<now()-interval '2 hours'; end if;
  select * into q from public.quotes where token_hash=p->>'hash' for update;
  if not found or q.expires<=clock_timestamp() or q.archived or q.state not in ('approved','pending','refused')
    or (q.state='pending' and q.valid<today) then return '{"error":"gone"}'; end if;
  if a<>'read' then
   if q.state<>'pending' or p->>'fingerprint' is distinct from q.fingerprint then return '{"error":"conflict"}'; end if;
   if a='approve' and ((p->>'consent')::boolean is not true or jsonb_array_length(p->'strokes') is null or jsonb_array_length(p->'strokes')<1) then return '{"error":"invalid"}';end if;
   update public.quotes set state=case when a='approve' then 'approved' else 'refused' end,
    decision=jsonb_build_object('id',gen_random_uuid(),'time',clock_timestamp(),'name',p->>'name','consent',a='approve',
     'strokes',p->'strokes','reason',p->>'reason','hash',q.fingerprint),
    revision=revision+1,updated_at=now() where id=q.id returning * into q;
  end if;
 else
  if not exists(select 1 from public.organizations where id=org and owner_id=actor_id) then return '{"error":"denied"}'; end if;
  if a='recovery' then
   insert into public.quote_recovery_keys(organization_id) values(org) on conflict do nothing;
   return (select jsonb_build_object('secret',secret) from public.quote_recovery_keys where organization_id=org);
  elsif a='defaults' then
   insert into public.quote_settings values(org,p->'preferences',decode(p->>'logo','base64'))
    on conflict(organization_id) do update set preferences=excluded.preferences,logo=excluded.logo;
   return '{}';
  elsif a='settings' then
   select jsonb_build_object('preferences',preferences,'logo',encode(logo,'base64')) into answer from public.quote_settings where organization_id=org;
   return coalesce(answer,'{}');
  elsif a='list' then
   with filtered as (
    select id,number,version,issued,valid,total,archived,created_at,doc->>'title' title,doc#>>'{client,name}' client,
    case when state='pending' and valid<today then 'expired' else state end status
    from public.quotes where organization_id=org and (p->>'archive'='all' or archived=(p->>'archive'='yes'))
    and (p->>'customer' is null or customer_id=(p->>'customer')::uuid)
    and (p->>'from' is null or issued>=(p->>'from')::date) and (p->>'to' is null or issued<=(p->>'to')::date)
    and (p->>'min' is null or total>=(p->>'min')::bigint) and (p->>'max' is null or total<=(p->>'max')::bigint)
    and lower(concat_ws(' ',number,doc->>'title',doc#>>'{client,name}')) like '%'||lower(coalesce(p->>'term',''))||'%'
   ), matches as (select * from filtered where p->>'status' is null or status=p->>'status'),
   page as (select * from matches order by case p->>'sort' when 'low' then total when 'high' then -total
    when 'old' then issued-today else today-issued end,created_at desc,id limit 12 offset (p->>'offset')::int)
   select jsonb_build_object('rows',coalesce((select jsonb_agg(page) from page),'[]'),'count',(select count(*) from matches),
    'stats',(select jsonb_object_agg(status,jsonb_build_array(num,amount::text)) from
     (select status,count(*) num,sum(total) amount from filtered group by status) g)) into answer;
   return answer;
  end if;
  if a='save' then perform pg_advisory_xact_lock(hashtextextended(org::text,43)); end if;
  select * into q from public.quotes where id=target and organization_id=org for update;
  if a='save' and q.id is null and (p->>'revision')::int=0 then
   if p->>'source' is not null then
    select * into src from public.quotes where id=(p->>'source')::uuid and organization_id=org for update;
    if not found or src.state='draft' or exists(select 1 from public.quotes where organization_id=org and number=src.number and version>src.version) then return '{"error":"conflict"}';end if;
    if src.state='pending' then
     update public.quotes set state='cancelled',token_hash=null,revision=revision+1 where id=src.id;
     insert into public.quote_events(organization_id,quote_id,action,actor) values(org,src.id,'superseded',actor_id);
    end if;
    q.number:=src.number; q.version:=src.version+1;
   else
    yr:=to_char(today,'YYYY');
    select count(distinct number)+1 into n from public.quotes where organization_id=org and number like 'ORC-'||yr||'-%';
    q.number:='ORC-'||yr||'-'||lpad(n::text,greatest(4,length(n::text)),'0'); q.version:=1;
   end if;
   insert into public.quotes(id,organization_id,number,version,total,doc,issued,revision) values(target,org,q.number,q.version,0,'{}',today,0) returning * into q;
  end if;
  if q.id is null then return '{"error":"gone"}';end if;
  if a='notify' then
   if q.archived or q.token_hash is null or q.token_hash is distinct from p->>'hash'
    or q.expires<=now() or q.state not in ('approved','pending') or (q.state='pending' and q.valid<today)
    then return '{"error":"gone"}';end if;
   perform pg_advisory_xact_lock(hashtextextended(org::text,64));
   if exists(select 1 from public.quote_events where quote_id=q.id and action='notify' and happened>now()-interval '1 minute')
    or (select count(*) from public.quote_events where organization_id=org and action='notify' and happened>now()-interval '1 hour')>=20
    then return '{"error":"rate"}';end if;
   insert into public.quote_events(organization_id,quote_id,action,actor) values(org,q.id,'notify',actor_id);
   return jsonb_build_object('recipient',q.doc#>>'{client,email}','number',q.number);
  end if;
  if a<>'get' then
   if q.revision is distinct from (p->>'revision')::integer then return '{"error":"conflict"}';end if;
   if a='save' and q.state='draft' and not q.archived then
    delete from public.quote_files where quote_id=q.id;
    for item in select value from jsonb_array_elements(p->'files') loop
     insert into public.quote_files values(org,q.id,(item->>'slot')::int,decode(item->>'data','base64'));
    end loop;
    q.doc:=d;q.customer_id:=(p->>'customer')::uuid;q.total:=(d#>>'{money,total}')::bigint;
    q.issued:=(d->>'issued')::date;q.valid:=(d->>'valid')::date;
   elsif a='issue' and q.state='draft' and not q.archived and q.valid>=today and q.customer_id is not null then
    q.state:='pending';
    q.fingerprint:=encode(sha256(convert_to(jsonb_build_array(q.number,q.version,q.doc)::text,'UTF8')),'hex');
   elsif a='share' and not q.archived and (q.state='approved' or (q.state='pending' and q.valid>=today)) then
    q.token_hash:=p->>'hash';q.expires:=now()+interval '7 days';
   elsif a='revoke' then q.token_hash:=null;q.expires:=null;
   elsif a='archive' then q.archived:=not q.archived;q.token_hash:=null;q.expires:=null;
   elsif a='cancel' and q.state in ('draft','pending') then q.state:='cancelled';q.token_hash:=null;q.expires:=null;
   else return '{"error":"invalid"}'; end if;
   update public.quotes set doc=q.doc,total=q.total,customer_id=q.customer_id,issued=q.issued,valid=q.valid,state=q.state,
    fingerprint=q.fingerprint,token_hash=q.token_hash,expires=q.expires,archived=q.archived,updated_at=now(),revision=revision+1
    where id=q.id returning * into q;
  end if;
 end if;
 if a not in ('get','read') then
  insert into public.quote_events(organization_id,quote_id,action,actor) values(q.organization_id,q.id,a,actor_id);
 end if;
 if a='save' then return jsonb_build_object('number',q.number,'revision',q.revision,'version',q.version);end if;
 answer:=(to_jsonb(q)-array['id','organization_id','customer_id','token_hash','revision','created_at','updated_at','expires'])
 ||jsonb_build_object('state',case when q.state='pending' and q.valid<today then 'expired' else q.state end,
 'files',coalesce((select jsonb_object_agg(slot,encode(data,'base64')) from public.quote_files where quote_id=q.id and
 (not remote or slot=-1 or (q.doc->'photos'->slot->>'show')::boolean)),'{}'));
 if remote then
  answer:=jsonb_set(answer,'{doc,photos}',coalesce((select jsonb_agg(value) from jsonb_array_elements(q.doc->'photos') where (value->>'show')::boolean),'[]'));
 else
  answer:=answer||jsonb_build_object('id',q.id,'customer',q.customer_id,'revision',q.revision,'expires',q.expires,
   'events',(select jsonb_agg(jsonb_build_object('action',action,'time',happened,'version',v.version) order by happened desc)
    from public.quote_events e join public.quotes v on v.id=e.quote_id where v.organization_id=org and v.number=q.number));
 end if;
 return answer;
end $$;
revoke all on function public.quote_command(text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.quote_command(text,uuid,uuid,jsonb) to service_role;
