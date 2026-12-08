create table public.profiles (
 id uuid primary key references auth.users on delete cascade,
 name text not null check (length(trim(name)) between 1 and 160),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.organizations (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null unique references auth.users on delete cascade,
 name text not null check (length(trim(name)) between 1 and 160),
 segment text not null check (segment in ('Barbearia','Salão de beleza','Oficina mecânica','Assistência técnica','Loja','Prestador de serviços','Outros')),
 phone text check (phone ~ '^\+[1-9][0-9]{6,14}$'),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.organization_members (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations on delete cascade,
 user_id uuid not null references auth.users on delete cascade,
 role text not null check (role in ('owner','member')),
 unique (organization_id,user_id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index members_user on public.organization_members(user_id);
create table public.subscriptions (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null unique references public.organizations on delete cascade,
 plan text not null default 'basic',
 status text not null default 'beta' check (status in ('beta','active','inactive')),
 customer_limit int not null default 300 check (customer_limit > 0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.customers (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations on delete cascade,
 name text not null check (length(trim(name)) between 1 and 160),
 phone text check (phone ~ '^\+[1-9][0-9]{6,14}$'),
 email text check (length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
 notes text check (length(notes)<=10000),
 status text not null default 'active' check (status in ('active','archived')),
 unique (organization_id,id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index customers_recent on public.customers(organization_id,status,created_at desc,id);
create index customers_created on public.customers(organization_id,created_at desc,id);
create table public.custom_field_definitions (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations on delete cascade,
 name text not null check (length(trim(name)) between 1 and 100),
 type text not null check (type in ('text','long','number','date','select','boolean')),
 required boolean not null default false,
 position int not null default 0 check (position>=0),
 options text[] not null default '{}',
 active boolean not null default true,
 unique (organization_id,id),
 check (array_to_string(options,'')<>'' or type<>'select'),
 check ((type='select' and cardinality(options) between 1 and 100 and array_position(options,null) is null) or (type<>'select' and cardinality(options)=0)),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index fields_org_position on public.custom_field_definitions(organization_id,position);
create table public.custom_field_values (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,
 customer_id uuid not null,
 definition_id uuid not null,
 value jsonb not null,
 unique (organization_id,customer_id,definition_id),
 foreign key (organization_id,customer_id) references public.customers(organization_id,id) on delete cascade,
 foreign key (organization_id,definition_id) references public.custom_field_definitions(organization_id,id) on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index values_definition on public.custom_field_values(organization_id,definition_id);
create table public.interactions (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,
 customer_id uuid not null,
 title text not null check(length(trim(title)) between 1 and 160),
 description text check(length(description)<=10000),
 occurred_on date not null check(isfinite(occurred_on)),
 amount numeric(12,2) check(amount>=0 and amount<='9999999999.99'),
 status text not null check(status in ('pending','progress','done','cancelled')),
 notes text check(length(notes)<=10000),
 foreign key (organization_id,customer_id) references public.customers(organization_id,id) on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index interactions_recent on public.interactions(organization_id,occurred_on desc,created_at desc,id);
create index interactions_created on public.interactions(organization_id,created_at desc,id);
create index interactions_customer on public.interactions(organization_id,customer_id,occurred_on desc);
create table public.tags (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations on delete cascade,
 name text not null check(length(trim(name)) between 1 and 80),
 color text not null check(color ~ '^#[0-9a-fA-F]{6}$'),
 unique(organization_id,id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index tags_name on public.tags(organization_id,lower(name));
create table public.customer_tags (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null,
 customer_id uuid not null,
 tag_id uuid not null,
 unique(organization_id,customer_id,tag_id),
 foreign key (organization_id,customer_id) references public.customers(organization_id,id) on delete cascade,
 foreign key (organization_id,tag_id) references public.tags(organization_id,id) on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index customer_tags_tag on public.customer_tags(organization_id,tag_id,customer_id);

create function public.is_member(org uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.organization_members where organization_id=org and user_id=auth.uid())
$$;
create function public.is_owner(org uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.organizations where id=org and owner_id=auth.uid())
$$;
create function public.touch_record() returns trigger language plpgsql set search_path='' as $$
begin
 if new.id<>old.id or new.created_at<>old.created_at then raise exception 'Identidade do registro é imutável'; end if;
 if tg_table_name in ('customers','interactions','tags','custom_field_definitions') then
   if new.organization_id<>old.organization_id then raise exception 'Empresa é imutável'; end if;
 end if;
 new.updated_at=now();
 return new;
end $$;

do $$ declare t text; begin
 foreach t in array array['profiles','organizations','organization_members','subscriptions','customers','custom_field_definitions','custom_field_values','interactions','tags','customer_tags'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public, anon, authenticated',t);
  execute format('create trigger touch before update on public.%I for each row execute function public.touch_record()',t);
 end loop;
 foreach t in array array['customers','custom_field_definitions','custom_field_values','interactions','tags','customer_tags','subscriptions','organization_members'] loop
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy member_read on public.%I for select to authenticated using (public.is_member(organization_id))',t);
 end loop;
 foreach t in array array['interactions','tags'] loop
  execute format('grant delete on public.%I to authenticated',t);
  execute format('create policy member_insert on public.%I for insert to authenticated with check (public.is_member(organization_id))',t);
  execute format('create policy member_update on public.%I for update to authenticated using (public.is_member(organization_id)) with check (public.is_member(organization_id))',t);
  execute format('create policy member_delete on public.%I for delete to authenticated using (public.is_member(organization_id))',t);
 end loop;
end $$;

grant select on public.profiles,public.organizations to authenticated;
grant update(name) on public.profiles to authenticated;
grant update(name,segment,phone) on public.organizations to authenticated;
grant update(status) on public.customers to authenticated;
grant delete on public.customers to authenticated;
grant insert(organization_id,customer_id,title,description,occurred_on,amount,status,notes), update(title,description,occurred_on,amount,status,notes) on public.interactions to authenticated;
grant insert(organization_id,name,color), update(name,color) on public.tags to authenticated;
grant insert(organization_id,name,type,required,position,options,active) on public.custom_field_definitions to authenticated;
grant update(name,required,position,options,active) on public.custom_field_definitions to authenticated;
create policy self_read on public.profiles for select to authenticated using(id=auth.uid());
create policy self_update on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
create policy org_read on public.organizations for select to authenticated using(public.is_member(id));
create policy org_update on public.organizations for update to authenticated using(public.is_owner(id)) with check(public.is_owner(id));
create policy customer_status on public.customers for update to authenticated using(public.is_member(organization_id)) with check(public.is_member(organization_id));
create policy customer_delete on public.customers for delete to authenticated using(public.is_member(organization_id));
create policy field_insert on public.custom_field_definitions for insert to authenticated with check(public.is_owner(organization_id));
create policy field_update on public.custom_field_definitions for update to authenticated using(public.is_owner(organization_id)) with check(public.is_owner(organization_id));

create function public.onboard(p_name text,p_responsible text,p_segment text,p_phone text,p_fields jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); org uuid;
begin
 if uid is null then raise exception 'Sessão necessária'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select id into org from public.organizations where owner_id=uid;
 if org is not null then return org; end if;
 if jsonb_typeof(p_fields) is distinct from 'array' or jsonb_array_length(p_fields)>30 then raise exception 'Campos inválidos'; end if;
 insert into public.profiles(id,name) values(uid,trim(p_responsible)) on conflict(id) do update set name=excluded.name;
 insert into public.organizations(owner_id,name,segment,phone) values(uid,trim(p_name),p_segment,p_phone) returning id into org;
 insert into public.organization_members(organization_id,user_id,role) values(org,uid,'owner');
 insert into public.subscriptions(organization_id) values(org);
 insert into public.custom_field_definitions(organization_id,name,type,position,options)
 select org,trim(item->>'name'),item->>'type',ordinality::int,
 array(select jsonb_array_elements_text(coalesce(item->'options','[]'::jsonb)))
 from jsonb_array_elements(p_fields) with ordinality as f(item,ordinality);
 return org;
end $$;

create function public.enforce_customer_limit() returns trigger language plpgsql security definer set search_path='' as $$
declare cap int;
begin
 if new.status='active' and (tg_op='INSERT' or old.status<>'active') then
  perform pg_advisory_xact_lock(hashtextextended(new.organization_id::text,1));
  select customer_limit into strict cap from public.subscriptions where organization_id=new.organization_id;
  if (select count(*) from public.customers where organization_id=new.organization_id and status='active') >= cap then raise exception 'Limite de clientes ativos atingido'; end if;
 end if;
 return new;
end $$;
create trigger customer_limit before insert or update of status on public.customers for each row execute function public.enforce_customer_limit();

create function public.save_customer(p_org uuid,p_id uuid,p_name text,p_phone text,p_email text,p_notes text,p_values jsonb,p_tags uuid[],p_updated_at timestamptz) returns uuid
language plpgsql security definer set search_path='' as $$
declare customer uuid; field record; val jsonb; literal text;
begin
 if not public.is_member(p_org) then raise exception 'Acesso negado' using errcode='42501'; end if;
 if jsonb_typeof(p_values) is distinct from 'object' then raise exception 'Campos inválidos'; end if;
 if exists(
  select 1 from jsonb_object_keys(p_values) as supplied(key)
  where not exists(select 1 from public.custom_field_definitions
   where organization_id=p_org and active and id::text=supplied.key)
 ) then raise exception 'Campos alterados. Reabra o formulário para continuar.'; end if;
 if p_id is null then
  insert into public.customers(organization_id,name,phone,email,notes) values(p_org,trim(p_name),p_phone,p_email,p_notes) returning id into customer;
 else
  update public.customers set name=trim(p_name),phone=p_phone,email=p_email,notes=p_notes where organization_id=p_org and id=p_id and updated_at=p_updated_at returning id into customer;
  if customer is null then raise exception 'Cliente alterado. Reabra o formulário para continuar.'; end if;
 end if;
 for field in select * from public.custom_field_definitions where organization_id=p_org and active order by id for share loop
  val:=p_values->field.id::text;
  if val is null or val='null'::jsonb then
   if field.required then raise exception 'Preencha o campo obrigatório %',field.name; end if;
   delete from public.custom_field_values where organization_id=p_org and customer_id=customer and definition_id=field.id;
   continue;
  end if;
  if exists(select 1 from public.custom_field_values where organization_id=p_org and customer_id=customer and definition_id=field.id and value=val) then continue; end if;
  literal:=val #>> '{}';
  if not (case field.type
   when 'text' then jsonb_typeof(val)='string' and length(trim(literal)) between 1 and 240
   when 'long' then jsonb_typeof(val)='string' and length(trim(literal)) between 1 and 10000
   when 'number' then jsonb_typeof(val)='number'
   when 'boolean' then jsonb_typeof(val)='boolean'
   when 'select' then jsonb_typeof(val)='string' and literal=any(field.options)
   when 'date' then jsonb_typeof(val)='string' and literal ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and to_char(literal::date,'YYYY-MM-DD')=literal
   else false end) then raise exception 'Valor inválido para %',field.name; end if;
  insert into public.custom_field_values(organization_id,customer_id,definition_id,value) values(p_org,customer,field.id,val)
  on conflict(organization_id,customer_id,definition_id) do update set value=excluded.value;
 end loop;
 delete from public.customer_tags where organization_id=p_org and customer_id=customer;
 insert into public.customer_tags(organization_id,customer_id,tag_id)
 select distinct p_org,customer,tag from unnest(p_tags) as tag;
 return customer;
end $$;

create function public.search_customers(p_org uuid,p_term text,p_status text,p_tag uuid,p_sort text,p_offset integer,p_limit integer default 20)
returns setof public.customers language sql stable security invoker set search_path='' as $$
 with term as (select replace(replace(replace(trim(p_term),chr(92),chr(92)||chr(92)),'%',chr(92)||'%'),'_',chr(92)||'_') as literal)
 select c.* from public.customers c cross join term
 where c.organization_id=p_org and (p_status is null or c.status=p_status)
 and (p_tag is null or exists(select 1 from public.customer_tags ct where ct.organization_id=p_org and ct.customer_id=c.id and ct.tag_id=p_tag))
 and (term.literal is null or term.literal='' or c.name ilike '%'||term.literal||'%' or c.phone ilike '%'||term.literal||'%' or c.email ilike '%'||term.literal||'%'
 or (p_term ~ '^[+0-9 .()-]+$' and regexp_replace(p_term,'[^0-9]','','g') <> '' and c.phone like '%'||regexp_replace(p_term,'[^0-9]','','g')||'%')
 or exists(select 1 from public.customer_tags ct join public.tags t on t.id=ct.tag_id and t.organization_id=ct.organization_id where ct.organization_id=p_org and ct.customer_id=c.id and t.name ilike '%'||term.literal||'%'))
 order by case when p_sort='name' then lower(c.name) end, case when p_sort='oldest' then c.created_at end asc, c.created_at desc,c.id
 limit least(greatest(p_limit,1),100) offset greatest(p_offset,0)
$$;

create function public.delete_account(p_confirmation text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_confirmation is distinct from 'EXCLUIR' then raise exception 'Confirmação inválida'; end if;
 delete from auth.users where id=auth.uid();
end $$;
revoke execute on function public.touch_record(),public.enforce_customer_limit(),public.is_member(uuid),public.is_owner(uuid),
public.onboard(text,text,text,text,jsonb),public.save_customer(uuid,uuid,text,text,text,text,jsonb,uuid[],timestamptz),
public.search_customers(uuid,text,text,uuid,text,integer,integer),public.delete_account(text) from public,anon,authenticated;
grant execute on function public.is_member(uuid),public.is_owner(uuid),public.onboard(text,text,text,text,jsonb),
public.save_customer(uuid,uuid,text,text,text,text,jsonb,uuid[],timestamptz),public.search_customers(uuid,text,text,uuid,text,integer,integer),public.delete_account(text) to authenticated;

create view public.recently_served with (security_invoker=true) as
select distinct organization_id,customer_id from public.interactions
where status='done' and occurred_on between current_date-29 and current_date;
revoke all on public.recently_served from public,anon,authenticated;
grant select on public.recently_served to authenticated;
create function public.count_recently_served(p_org uuid) returns bigint language sql stable security invoker set search_path='' as $$
 select count(*) from public.recently_served where organization_id=p_org
$$;
revoke execute on function public.count_recently_served(uuid) from public,anon;
grant execute on function public.count_recently_served(uuid) to authenticated;

create function public.update_settings(p_org uuid,p_responsible text,p_name text,p_segment text,p_phone text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_member(p_org) then raise exception 'Acesso negado' using errcode='42501'; end if;
 insert into public.profiles(id,name) values(auth.uid(),trim(p_responsible))
 on conflict(id) do update set name=excluded.name;
 if p_name is not null then
  if not public.is_owner(p_org) then raise exception 'Acesso negado' using errcode='42501'; end if;
  update public.organizations set name=trim(p_name),segment=p_segment,phone=p_phone where id=p_org;
 end if;
end $$;

create function public.export_customers(p_org uuid) returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if not public.is_owner(p_org) then raise exception 'Acesso negado' using errcode='42501'; end if;
 return jsonb_build_object(
  'fields',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'name',f.name) order by f.position,f.id)
   from public.custom_field_definitions f where f.organization_id=p_org),'[]'::jsonb),
  'customers',coalesce((select jsonb_agg(to_jsonb(c)-'organization_id' ||
   jsonb_build_object(
    'values',coalesce((select jsonb_object_agg(v.definition_id,v.value) from public.custom_field_values v where v.organization_id=p_org and v.customer_id=c.id),'{}'::jsonb),
    'tags',(select jsonb_agg(t.name order by t.name) from public.customer_tags ct join public.tags t on t.organization_id=ct.organization_id and t.id=ct.tag_id where ct.organization_id=p_org and ct.customer_id=c.id)
   ) order by c.created_at,c.id)
   from public.customers c where c.organization_id=p_org),'[]'::jsonb)
 );
end $$;
revoke execute on function public.update_settings(uuid,text,text,text,text), public.export_customers(uuid) from public,anon;
grant execute on function public.update_settings(uuid,text,text,text,text), public.export_customers(uuid) to authenticated;
