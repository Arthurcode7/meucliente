-- Exclusivo da instância de teste descartável qa_v2. Nunca aplicar em produção.
do $$ begin if current_database()<>'qa_v2' then raise exception 'Apenas QA isolado'; end if; end $$;
create function public.fixture_plan() returns trigger language plpgsql security definer set search_path='' as $$
declare email_address text;
begin
 select u.email into email_address from auth.users u join public.organizations o on u.id=o.owner_id where o.id=new.organization_id;
 if email_address like 'qa-%@example.test' then
  new.status:='active';new.paid_until:=now()+interval '1 month';
  if email_address like 'qa-team-%' then new.plan:='professional';new.customer_limit:=750;end if;
 end if;
 return new;
end $$;
create trigger fixture_plan before insert on public.subscriptions for each row execute function public.fixture_plan();
