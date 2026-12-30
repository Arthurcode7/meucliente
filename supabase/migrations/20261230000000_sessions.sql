-- Limite do aplicativo por identidade, sem coletar IP, impressão digital ou segredo.
-- O Auth continua responsável por login, renovação e recuperação de senha.
create table public.account_sessions(
 session_id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 started_at timestamptz not null,
 revoked_at timestamptz
);
create index account_sessions_user on public.account_sessions(user_id,started_at desc);
alter table public.account_sessions enable row level security;
revoke all on public.account_sessions from public,anon,authenticated,service_role;

-- Preserva acessos anteriores em ordem de login, sem reativar os mais antigos.
insert into public.account_sessions(session_id,user_id,started_at,revoked_at)
select id,user_id,created_at,case when position>2 then now() end
from (
 select s.*,row_number() over(partition by user_id order by created_at desc,id desc) as position
 from auth.sessions s where s.not_after is null or s.not_after>now()
) ranked;

create function public.session_allowed() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from public.account_sessions a
  join auth.sessions s on s.id=a.session_id and s.user_id=a.user_id
  where a.user_id=auth.uid() and a.session_id=(auth.jwt()->>'session_id')::uuid
    and a.revoked_at is null and (s.not_after is null or s.not_after>now())
 )
$$;

create function public.register_session() returns boolean
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid();
 sid uuid:=(auth.jwt()->>'session_id')::uuid;
begin
 if sid is null or u is null then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,29));
 if not exists(select 1 from auth.sessions where id=sid and user_id=u and (not_after is null or not_after>now())) then
  return false;
 end if;
 -- Elimina apenas referências sem sessão correspondente. Um JWT revogado nunca
 -- pode remover sua própria marca de bloqueio e se reinscrever.
 delete from public.account_sessions a where a.user_id=u and
  not exists(select 1 from auth.sessions s where s.user_id=u and s.id=a.session_id);
 insert into public.account_sessions(session_id,user_id,started_at)
 select id,user_id,created_at from auth.sessions where id=sid and user_id=u
 on conflict(session_id) do nothing;
 update public.account_sessions set revoked_at=now() where user_id=u and session_id in (
  select a.session_id from public.account_sessions a join auth.sessions s on s.id=a.session_id
  where a.user_id=u and a.revoked_at is null and (s.not_after is null or s.not_after>now())
  order by a.started_at desc,a.session_id desc offset 2
 );
 return public.session_allowed();
end $$;

create function public.account_devices(revoke_id uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid();
 sid uuid:=(auth.jwt()->>'session_id')::uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended(u::text,29));
 if not public.session_allowed() then raise insufficient_privilege; end if;
 if revoke_id is not null then
  update public.account_sessions set revoked_at=now()
   where user_id=u and session_id=revoke_id and session_id<>sid and revoked_at is null;
  if not found then raise insufficient_privilege; end if;
 end if;
 return (
  select coalesce(jsonb_agg(jsonb_build_object(
   'id',a.session_id,'current',a.session_id=sid,'started',a.started_at,
   'label',case when s.user_agent ~* 'Android|iPhone|iPad|Mobile' then 'Celular ou tablet'
     when s.user_agent ~* 'Windows|Linux|Macintosh' then 'Computador' else 'Sessão' end
  ) order by a.started_at desc),'[]'::jsonb)
  from public.account_sessions a join auth.sessions s on s.id=a.session_id and s.user_id=u
  where a.user_id=u and a.revoked_at is null and (s.not_after is null or s.not_after>now())
 );
end $$;

revoke all on function public.session_allowed(),public.register_session(),public.account_devices(uuid) from public,anon;
grant execute on function public.session_allowed(),public.register_session(),public.account_devices(uuid) to authenticated;

-- Complementa as políticas de empresa, inclusive nas tabelas com leitura direta.
do $$ declare t text; begin
 foreach t in array array['profiles','organizations','organization_members','subscriptions','customers',
  'custom_field_definitions','custom_field_values','interactions','tags','customer_tags',
  'pix_payments','quotes','quote_files','quote_events','quote_settings','quote_recovery_keys','quote_limits','quote_costs']
 loop
  if to_regclass('public.'||t) is not null then
   execute format('create policy require_active_session on public.%I as restrictive for all to authenticated
    using ((select public.session_allowed())) with check ((select public.session_allowed()))',t);
  end if;
 end loop;
end $$;
