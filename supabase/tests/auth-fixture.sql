-- Fixture exclusiva do PostgreSQL local em memória. O Supabase fornece estes objetos.
create role anon;
create role authenticated;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth to authenticated,anon;
insert into auth.users values ('10000000-0000-4000-8000-000000000001'),('20000000-0000-4000-8000-000000000002'),('30000000-0000-4000-8000-000000000003');

-- Sessões sintéticas exclusivas deste banco em memória.
create table auth.sessions(
 id uuid primary key, user_id uuid not null references auth.users on delete cascade,
 created_at timestamptz not null default now(), not_after timestamptz, user_agent text
);
create function auth.jwt() returns jsonb language sql stable as $$
 select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,jsonb_build_object('session_id',auth.uid()))
$$;
insert into auth.sessions(id,user_id) select id,id from auth.users;
create function auth.new_fixture_session() returns trigger language plpgsql as $$
begin
 insert into auth.sessions(id,user_id) values(new.id,new.id);
 return new;
end $$;
create trigger fixture_session after insert on auth.users for each row execute function auth.new_fixture_session();
