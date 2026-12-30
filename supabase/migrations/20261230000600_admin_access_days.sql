create or replace function public.admin_action(org uuid,action text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare old_state jsonb; new_state jsonb; why text; n int; offer text; expiry timestamptz; s public.subscriptions;
begin
 if not public.is_super_admin() then raise insufficient_privilege;end if;
 if org is null or jsonb_typeof(payload) is distinct from 'object' then raise exception 'Confira os dados.';end if;
 why:=nullif(trim(payload->>'reason'),'');
 if (action<>'note' and why is null) or length(why)>500 then raise exception 'Informe o motivo em até 500 caracteres.';end if;
 perform pg_advisory_xact_lock(hashtextextended(org::text,1));
 select * into strict s from public.subscriptions where organization_id=org for update;
 if action in ('block','schedule','cancel','delete') and exists(select from public.organizations where id=org and owner_id=auth.uid())
 then raise exception 'Não bloqueie a empresa da administração.';end if;
 perform public.admin_tick_one(org);
 old_state:=public.admin_status(org);
 if old_state->>'status'='deleted' and action not in ('restore','note') then raise exception 'Restaure a empresa primeiro.';end if;
 insert into public.admin_controls(organization_id) values(org) on conflict do nothing;
 offer:=case when s.plan='basic' then 'individual' else s.plan end;
 if action in ('extend','schedule') then
  n:=(payload->>'days')::int;
  if n is null or n not between 1 and 3650 then raise exception 'Escolha de 1 a 3650 dias.';end if;
 end if;
 case action
 when 'note' then
  if length(payload->>'note')>2000 or payload->>'note' is null then raise exception 'Use até 2000 caracteres.';end if;
  update public.admin_controls set note=payload->>'note' where organization_id=org;
 when 'block' then
  update public.admin_controls set blocked_at=coalesce(blocked_at,now()),cancelled_at=null where organization_id=org;
 when 'unblock' then
  if old_state->>'status'<>'blocked' then raise exception 'A empresa não está bloqueada.';end if;
  update public.admin_controls set blocked_at=null,defer_until=null where organization_id=org;
  if not public.paid_access(org) then raise exception 'Use Liberar acesso para conceder novos dias.';end if;
 when 'schedule' then
  update public.admin_controls set delete_at=now()+n*interval '1 day' where organization_id=org;
 when 'unschedule' then
  if old_state->>'status'<>'scheduled' then raise exception 'Não há exclusão agendada.';end if;
  update public.admin_controls set delete_at=null,defer_until=now()+interval '30 days' where organization_id=org;
 when 'delete' then
  if old_state->>'status'<>'scheduled' or (old_state->>'delete_at')::timestamptz>now() or payload->>'confirm' is distinct from 'EXCLUIR'
   then raise exception 'Aguarde o prazo da exclusão e confirme.';end if;
  update public.admin_controls set deleted_at=now() where organization_id=org;
 when 'restore' then
  if old_state->>'status'<>'deleted' then raise exception 'Empresa não excluída.';end if;
  update public.admin_controls set deleted_at=null,delete_at=null,defer_until=now()+interval '30 days' where organization_id=org;
 when 'cancel' then
  update public.admin_controls set cancelled_at=now(),delete_at=null,blocked_at=null where organization_id=org;
  update public.subscriptions set status='inactive',paid_until=null where organization_id=org;
 when 'plan' then
  offer:=payload->>'plan';
  if not exists(select from public.plan_catalog where id=offer) then raise exception 'Plano inválido.';end if;
  if s.plan='basic' and s.paid_until is null then raise exception 'Libere o período no plano desejado.';end if;
  perform public.apply_plan(org,offer,s.paid_until);
 when 'extend','release' then
  -- Clientes antigos podem enviar apenas os dias ou solicitar um mês.
  if payload ? 'plan' then
   offer:=payload->>'plan';
   if not exists(select from public.plan_catalog where id=offer) then raise exception 'Plano inválido.';end if;
  end if;
  if action='release' then
   expiry:=greatest(now(),s.paid_until)+interval '1 month';
  else expiry:=greatest(now(),s.paid_until)+n*interval '1 day';end if;
  perform public.apply_plan(org,offer,expiry);
  update public.admin_controls set blocked_at=null,delete_at=null,cancelled_at=null,defer_until=null where organization_id=org;
 else raise exception 'Ação inválida.';end case;
 new_state:=public.admin_status(org);
 insert into public.admin_audit(organization_id,actor,action,before_state,after_state,reason)
 values(org,auth.uid(),action,old_state,new_state,why);
 return new_state;
end $$;
revoke all on function public.admin_action(uuid,text,jsonb) from public,anon;
grant execute on function public.admin_action(uuid,text,jsonb) to authenticated;
