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
