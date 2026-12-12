-- Salva o perfil e a seleção de campos na mesma transação, sob as políticas do responsável.
create function public.update_segment_fields(
 p_org uuid, p_responsible text, p_name text, p_segment text, p_phone text,
 p_previous text, p_disable uuid[], p_enable uuid[], p_create jsonb
) returns void language plpgsql security invoker set search_path='' as $$
declare
 current_segment text;
 item jsonb;
 next_position int;
begin
 if not public.is_owner(p_org) then raise exception 'Acesso negado' using errcode='42501'; end if;
 select segment into strict current_segment from public.organizations where id=p_org for update;
 if current_segment is distinct from p_previous then
  raise exception 'Campos alterados. Reabra o formulário para continuar.';
 end if;
 if p_name is null or jsonb_typeof(p_create) is distinct from 'array' or jsonb_array_length(p_create)>30 then
  raise exception 'Campos inválidos' using errcode='23514';
 end if;
 perform public.update_settings(p_org,p_responsible,p_name,p_segment,p_phone);
 update public.custom_field_definitions set active=(id=any(p_enable))
 where organization_id=p_org and (id=any(p_enable) or id=any(p_disable));
 select coalesce(max(position),0) into next_position from public.custom_field_definitions where organization_id=p_org;
 for item in select value from jsonb_array_elements(p_create) loop
  if exists(select 1 from public.custom_field_definitions
            where organization_id=p_org and lower(trim(name))=lower(trim(item->>'name'))) then
   raise exception 'Campos alterados. Reabra o formulário para continuar.';
  end if;
  next_position:=next_position+1;
  insert into public.custom_field_definitions(organization_id,name,type,position)
  values(p_org,trim(item->>'name'),item->>'type',next_position);
 end loop;
end $$;
revoke execute on function public.update_segment_fields(uuid,text,text,text,text,text,uuid[],uuid[],jsonb) from public,anon;
grant execute on function public.update_segment_fields(uuid,text,text,text,text,text,uuid[],uuid[],jsonb) to authenticated;
