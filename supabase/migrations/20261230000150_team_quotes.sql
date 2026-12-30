-- A RPC continua privada do serviço; a API autentica a sessão antes de informar actor_id.
-- A autoria de um rascunho não é um campo editável do documento.
create index quote_save_actor on public.quote_events(quote_id,actor) where action='save';

create or replace function public.quote_command(a text, org uuid, actor_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 staff boolean:=false; can_write boolean:=false; can_share boolean:=false;
 current_plan text;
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
  -- Ordem de bloqueio comum à troca de plano e à revogação de permissões.
  perform pg_advisory_xact_lock_shared(hashtextextended(org::text,1));
  select plan into current_plan from public.subscriptions where organization_id=org;
  if not found then return '{"error":"denied"}'; end if;
  if not exists(select 1 from public.organizations where id=org and owner_id=actor_id) then
   select m.quotes, m.can_share_quotes and (s.links or current_plan='basic')
    into can_write,can_share
    from public.organization_members m
    join public.plan_catalog s on s.id=case when current_plan='basic' then 'individual' else current_plan end
    where m.organization_id=org and m.user_id=actor_id and m.role='member' and m.removed_at is null for share of m;
   if not found or not public.paid_access(org) or not (can_write or can_share)
      or not (a in ('get','list') or (can_share and a in ('share','revoke'))
         or (can_write and a in ('recovery','save','validate_issue','issue')))
      or p->>'source' is not null then return '{"error":"denied"}'; end if;
   staff:=true;
  elsif a not in ('list','get','settings','revoke') and not public.paid_access(org) then
   return '{"error":"denied"}';
  end if;
  if a='recovery' then
   insert into public.quote_recovery_keys(organization_id) values(org) on conflict do nothing;
   return (select jsonb_build_object('secret',case when staff then
    encode(sha256(convert_to('staff-v1:'||actor_id::text||':'||secret,'UTF8')),'hex') else secret end) from public.quote_recovery_keys where organization_id=org);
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
    from public.quotes x where organization_id=org and (not staff or fingerprint is not null or
     (can_write and state='draft' and not archived and (select bool_and(e.actor is not distinct from actor_id)
       from public.quote_events e where e.quote_id=x.id and e.action='save')))
    and (p->>'archive'='all' or archived=(p->>'archive'='yes'))
    and (p->>'customer' is null or customer_id=(p->>'customer')::uuid)
    and (p->>'from' is null or issued>=(p->>'from')::date) and (p->>'to' is null or issued<=(p->>'to')::date)
    and (p->>'min' is null or total>=(p->>'min')::bigint) and (p->>'max' is null or total<=(p->>'max')::bigint)
    and lower(concat_ws(' ',number,doc->>'title',doc#>>'{client,name}')) like '%'||lower(coalesce(p->>'term',''))||'%'
   ), matches as (select * from filtered where p->>'status' is null or status=p->>'status'),
   page as (select * from matches order by case p->>'sort' when 'low' then total when 'high' then -total
    when 'old' then issued-today else today-issued end,created_at desc,id limit 12 offset (p->>'offset')::int)
   select jsonb_build_object('rows',coalesce((select jsonb_agg(page) from page),'[]'),'count',(select count(*) from matches),
    'offset',(p->>'offset')::integer) into answer;
   return answer;
  end if;
  if a='save' then perform pg_advisory_xact_lock(hashtextextended(org::text,43)); end if;
  select * into q from public.quotes where id=target and organization_id=org for update;
  if staff and q.id is not null then
   if q.fingerprint is null then
    -- Até uma edição do titular pode incluir dados particulares. Nesse caso
    -- somente o titular volta a editar ou ler a parte privada do rascunho.
    if not can_write or q.state<>'draft' or q.archived or a not in ('get','save','validate_issue','issue')
       or (select bool_and(e.actor is not distinct from actor_id)
           from public.quote_events e where e.quote_id=q.id and e.action='save') is not true
    then return '{"error":"gone"}'; end if;
   elsif a not in ('get','share','revoke') then return '{"error":"denied"}';
   end if;
  end if;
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
   insert into public.quotes(id,organization_id,number,version,total,doc,issued,revision) values(target,org,q.number,q.version,0,'{}',today,0) on conflict (id) do nothing returning * into q;
  end if;
  if q.id is null then return '{"error":"gone"}';end if;
  if a='validate_issue' then
   return jsonb_build_object('doc',q.doc,'total',q.total,'revision',q.revision);
  end if;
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
   -- Uma resposta perdida pode levar à repetição da mesma edição. Compare o
   -- documento normalizado, inclusive hashes das fotos, sob o bloqueio da linha.
   if a='save' and q.state='draft' and not q.archived
    and q.revision=(p->>'revision')::integer+1
    and q.customer_id is not distinct from (p->>'customer')::uuid and q.doc=d
    and (not (p ? 'costs') or (select inputs from public.quote_costs where quote_id=q.id and organization_id=org) is not distinct from p->'costs') then
    return jsonb_build_object('costsSaved',p ? 'costs','number',q.number,'revision',q.revision,'version',q.version);
   end if;
   if q.revision is distinct from (p->>'revision')::integer then return '{"error":"conflict"}';end if;
   if a='save' and q.state='draft' and not q.archived then
    -- Reutilize bytes apenas quando a foto já pertence à mesma versão bloqueada.
    for item in select value from jsonb_array_elements(d->'photos') loop
     if not exists(select 1 from jsonb_array_elements(p->'files') f where f->>'slot'=item->>'slot')
        and (q.doc->'photos'->((item->>'slot')::int)->>'digest') is distinct from (item->>'digest')
     then return '{"error":"conflict"}'; end if;
    end loop;
    delete from public.quote_files where quote_id=q.id and slot>=jsonb_array_length(d->'photos');
    for item in select value from jsonb_array_elements(p->'files') loop
     insert into public.quote_files values(org,q.id,(item->>'slot')::int,decode(item->>'data','base64'))
     on conflict (quote_id,slot) do update set data=excluded.data
     where quote_files.data is distinct from excluded.data;
    end loop;
    if p ? 'costs' then
     insert into public.quote_costs(organization_id,quote_id,inputs) values(org,q.id,p->'costs')
     on conflict(quote_id) do update set inputs=excluded.inputs where quote_costs.inputs<>excluded.inputs;
    end if;
    q.doc:=d;q.customer_id:=(p->>'customer')::uuid;q.total:=(d#>>'{money,total}')::bigint;
    q.issued:=(d->>'issued')::date;q.valid:=(d->>'valid')::date;
   elsif a='issue' and q.state='draft' and not q.archived and q.valid>=today and nullif(btrim(q.doc#>>'{client,name}'),'') is not null then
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
 if a='save' then return jsonb_build_object('costsSaved',p ? 'costs','number',q.number,'revision',q.revision,'version',q.version);end if;
 -- Rascunho de autoria exclusiva passou pela checagem sob lock, inclusive os custos.
 if staff and a='get' and q.state='draft' then staff:=false; end if;
 answer:=(to_jsonb(q)-array['id','organization_id','customer_id','token_hash','revision','created_at','updated_at','expires'])
 ||jsonb_build_object('state',case when q.state='pending' and q.valid<today then 'expired' else q.state end,
 'files',coalesce((select jsonb_object_agg(slot,encode(data,'base64')) from public.quote_files where quote_id=q.id and slot>=0 and
 ((not remote and not staff) or (q.doc->'photos'->slot->>'show')::boolean)),'{}'));
 if remote or staff then
  answer:=jsonb_set(answer,'{doc,photos}',coalesce((select jsonb_agg(value) from jsonb_array_elements(q.doc->'photos') where (value->>'show')::boolean),'[]'));
  if staff then
   answer:=answer||jsonb_build_object('staff',true,'id',q.id,'revision',q.revision,'expires',q.expires);
  end if;
 else
  if a='get' then
   answer:=answer||jsonb_build_object('costs',(select inputs from public.quote_costs where quote_id=q.id and organization_id=org));
  end if;
  answer:=answer||jsonb_build_object('id',q.id,'customer',q.customer_id,'revision',q.revision,'expires',q.expires,
   'events',(select jsonb_agg(jsonb_build_object('action',action,'time',happened,'version',v.version) order by happened desc)
    from public.quote_events e join public.quotes v on v.id=e.quote_id where v.organization_id=org and v.number=q.number));
 end if;
 return answer;
end $$;
revoke all on function public.quote_command(text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.quote_command(text,uuid,uuid,jsonb) to service_role;
