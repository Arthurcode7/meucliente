-- A única permissão de exclusão é esta operação atômica do proprietário.
create function public.change_segment_and_remove_fields(
 p_org uuid,p_responsible text,p_name text,p_segment text,p_phone text,
 p_previous text,p_enable uuid[],p_create jsonb,p_remove jsonb,p_confirmation text
) returns void language plpgsql security definer set search_path='' as $$
declare
 removed integer;
begin
 if not public.is_owner(p_org) then raise exception 'Acesso negado' using errcode='42501'; end if;
 if p_confirmation is distinct from 'EXCLUIR' or p_previous is not distinct from p_segment
    or jsonb_typeof(p_remove) is distinct from 'array' or jsonb_array_length(p_remove)=0 then
  raise exception 'Confirmação inválida' using errcode='23514';
 end if;
 -- A função anterior bloqueia a empresa e valida o segmento antes de alterar o perfil.
 perform public.update_segment_fields(p_org,p_responsible,p_name,p_segment,p_phone,p_previous,'{}',p_enable,p_create);
 -- Mantenha este catálogo em sincronia com suggestions em src/utils/data.js.
 with catalog(segment,name,kind) as (values
  ('Barbearia','Corte preferido','text'),('Barbearia','Barbeiro preferido','text'),
  ('Barbearia','Frequência de visitas','text'),('Salão de beleza','Serviço preferido','text'),
  ('Salão de beleza','Profissional preferido','text'),('Oficina mecânica','Placa do veículo','text'),
  ('Oficina mecânica','Modelo','text'),('Oficina mecânica','Marca','text'),
  ('Oficina mecânica','Ano','number'),('Oficina mecânica','Quilometragem','number'),
  ('Assistência técnica','Modelo do aparelho','text'),('Assistência técnica','Marca','text'),
  ('Assistência técnica','Defeito informado','long'),('Loja','Preferências','long'),
  ('Prestador de serviços','Serviço de interesse','text')
 )
 delete from public.custom_field_definitions f
 using jsonb_to_recordset(p_remove) as r(id uuid,updated_at timestamptz)
 where f.organization_id=p_org and f.id=r.id and f.active and f.updated_at=r.updated_at
 and exists(select 1 from catalog where segment=p_previous and name=f.name and kind=f.type)
 and not exists(select 1 from catalog where segment=p_segment and name=f.name);
 get diagnostics removed=row_count;
 if removed<>jsonb_array_length(p_remove) then
  raise exception 'Campos alterados. Reabra o formulário para continuar.';
 end if;
end $$;
revoke execute on function public.change_segment_and_remove_fields(uuid,text,text,text,text,text,uuid[],jsonb,jsonb,text) from public,anon;
grant execute on function public.change_segment_and_remove_fields(uuid,text,text,text,text,text,uuid[],jsonb,jsonb,text) to authenticated;
