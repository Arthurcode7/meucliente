import {installOption,bindInstall} from '../pwa.js'
import { bindSegmentFields,confirmSegmentChange } from './segment-fields.js'
import { heading,input,area,select,button,formError,bindForm,toast,popup,closePopup,confirmAction,empty } from '../components/ui.js'
import { escape as e,segments,types,plan,phone,csv,display,localDate } from '../utils/data.js'
import { supabase,rpc,rows,scoped,table } from '../services/supabase.js'
import { getFields,tagChip } from './customers.js'
export async function settings(ctx) {
 const org=ctx.org
 const owner=org.owner_id===ctx.session.user.id
 const [fields,tags,subscription]=await Promise.all([
  getFields(org.id),rows(scoped('tags',org.id).order('name')),
  rows(scoped('subscriptions',org.id).maybeSingle())
 ])
 return {fields,tags,owner,html:heading('Configurações','Gerencie sua empresa, suas preferências e seus dados.')+
 `<div class="settings-grid">
 <section class="panel settings-panel"><h2>Empresa e perfil</h2><form id="company-form" class="stack">
 ${input('Nome do responsável','responsible',ctx.profile?.name,{required:true})}
 ${owner?input('Empresa','name',org.name,{required:true})+select('Segmento','segment',segments.map(value=>[value,value]),org.segment)+'<button type="button" class="button secondary" id="review-fields" aria-controls="segment-fields" aria-expanded="false">Revisar campos do segmento</button><div id="segment-fields" aria-live="polite" hidden></div>'+input('Telefone comercial','phone',org.phone,{type:'tel',max:40}):`<p>${e(org.name)} · ${e(org.segment)}</p>`}
 ${input('E-mail da conta','email',ctx.session.user.email,{type:'email',max:254}).replace('<input','<input readonly')}
 ${formError}${button('Salvar informações','button primary','','type="submit"')}</form></section>
 <section class="panel settings-panel"><h2>Aparência</h2><div id="theme-choice">${select('Tema da interface','theme',[['system','Seguir o dispositivo'],['light','Claro'],['dark','Escuro']],ctx.theme())}</div>${installOption()}<hr><h2>Plano</h2><p><strong>${plan.name}</strong></p><p>Limite de ${subscription?.customer_limit??'—'} clientes ativos. Preço previsto de ${plan.price}/mês. A assinatura será disponibilizada futuramente.</p><hr><h2>Exportação</h2><p>Baixe seus clientes ativos e arquivados com os campos personalizados.</p>${owner?button('Exportar clientes em CSV','button secondary','download','type="button" id="export-data"'):'<p>A exportação está disponível para o responsável pela empresa.</p>'}</section>
 <section class="panel settings-panel"><div class="inline-heading"><h2>Campos personalizados</h2>${owner?button('Novo campo','button secondary','plus','type="button" id="new-field"'):''}</div><p>Evite guardar CPF, informações médicas ou outros dados sensíveis.</p>
 ${fields.length?`<ul class="settings-list">${fields.map(field=>`<li><div><strong>${e(field.name)}</strong><small>${types[field.type]} · ${field.active?'Ativo':'Inativo'}${field.required?' · Obrigatório':''}</small></div>${owner?button('Editar','button secondary','pencil',`type="button" data-field="${field.id}"`):''}</li>`).join('')}</ul>`:empty('Nenhum campo personalizado','','sliders-horizontal')}</section>
 <section class="panel settings-panel"><div class="inline-heading"><h2>Tags</h2>${button('Nova tag','button secondary','plus','type="button" id="new-tag"')}</div>
 ${tags.length?`<ul class="settings-list">${tags.map(tag=>`<li>${tagChip(tag)}<div class="actions">${button('Editar','button secondary','pencil',`type="button" data-tag="${tag.id}"`)}${button('Excluir','button danger-outline','trash-2',`type="button" data-delete-tag="${tag.id}"`)}</div></li>`).join('')}</ul>`:empty('Nenhuma tag cadastrada','','tags')}</section>
 <section class="panel settings-panel"><h2>Alterar senha</h2><form id="password-form" class="stack">${input('Senha atual','current','',{type:'password',required:true,max:128,autocomplete:'current-password'})}${input('Nova senha','password','',{type:'password',required:true,min:8,max:128,autocomplete:'new-password'})}${input('Confirme a nova senha','confirmation','',{type:'password',required:true,min:8,max:128,autocomplete:'new-password'})}${formError}${button('Alterar senha','button primary','','type="submit"')}</form></section>
 <section class="panel settings-panel"><h2>Excluir conta</h2><p>${owner?'Exclua sua conta e os dados da empresa que você possui.':'Exclua sua conta e seus vínculos de acesso.'} Essa ação é permanente.</p>${button('Excluir minha conta','button danger-outline','trash-2','type="button" id="delete-account"')}</section>
 </div>`}
}
function editorField(ctx,field={}) {
 const existing=Boolean(field.id)
 const dialog=popup(existing?'Editar campo':'Novo campo',`<form class="stack">
 ${input('Nome','name',field.name,{max:100,required:true})}
 ${existing?`<p>Tipo <strong>${types[field.type]}</strong></p>`:select('Tipo','type',Object.entries(types),'text')}
 <div id="field-options">${area('Opções (uma por linha)','options',field.options?.join('\n'),10000)}</div>
 <label>Ordem de exibição<input name="position" type="number" min="0" max="2147483647" value="${field.position??0}" required></label>
 <label class="check"><input name="required" type="checkbox" ${field.required?'checked':''}> Campo obrigatório</label>
 <label class="check"><input name="active" type="checkbox" ${field.active!==false?'checked':''}> Campo ativo</label>
 ${existing?'<p class="muted">Desative o campo para preservar seu histórico. Opções antigas continuam visíveis em registros existentes.</p>':''}
 ${formError}${button('Salvar campo','button primary','','type="submit"')}</form>`,async data=>{
  const type=field.type??data.get('type')
  const options=type==='select'?[...new Set(data.get('options').split('\n').map(value=>value.trim()).filter(Boolean))]:[]
  const payload={name:data.get('name').trim(),position:Number(data.get('position')),required:data.has('required'),active:data.has('active'),options}
  if(!payload.name) throw new Error('Informe o nome do campo.')
  if(type==='select'&&(!options.length||options.length>100)) throw new Error('Informe de 1 a 100 opções.')
  if(existing) await rows(table('custom_field_definitions').update(payload).eq('organization_id',ctx.org.id).eq('id',field.id).select('id').single())
  else await rows(table('custom_field_definitions').insert({...payload,type,organization_id:ctx.org.id}).select('id').single())
  closePopup()
  toast('Campo salvo.')
  ctx.reload()
 })
 const typeSelect=dialog.querySelector('[name=type]')
 const update=()=>{ dialog.querySelector('#field-options').hidden=(field.type??typeSelect.value)!=='select' }
 if(typeSelect) typeSelect.onchange=update
 update()
}
function editorTag(ctx,tag={}) {
 popup(tag.id?'Editar tag':'Nova tag',`<form class="stack">${input('Nome','name',tag.name,{required:true,max:80})}
 ${input('Cor','color',tag.color??'#5b4ce6',{type:'color'})}${formError}${button('Salvar tag','button primary','','type="submit"')}</form>`,async data=>{
  const name=data.get('name').trim()
  if(!name) throw new Error('Informe o nome da tag.')
  const payload={name,color:data.get('color')}
  if(tag.id) await rows(table('tags').update(payload).eq('organization_id',ctx.org.id).eq('id',tag.id).select('id').single())
  else await rows(table('tags').insert({...payload,organization_id:ctx.org.id}).select('id').single())
  closePopup()
  toast('Tag salva.')
  ctx.reload()
 })
}
async function exportCustomers(org) {
 const data=await rpc('export_customers',{p_org:org})
 const fields=data.fields
 const cells=[['Nome','Telefone','E-mail','Observações','Status','Cadastro','Última atualização','Tags',...fields.map(field=>field.name)]]
 for(const customer of data.customers) {
  cells.push([customer.name,customer.phone,customer.email,customer.notes,customer.status==='active'?'Ativo':'Arquivado',customer.created_at,customer.updated_at,(customer.tags??[]).join(', '),
   ...fields.map(field=>Object.hasOwn(customer.values,field.id)?display(customer.values[field.id]):'')])
 }
 const url=URL.createObjectURL(new Blob([csv(cells)],{type:'text/csv;charset=utf-8;'}))
 const anchor=document.createElement('a')
 anchor.href=url
 anchor.download='meucliente-'+localDate()+'.csv'
 anchor.click()
 setTimeout(()=>URL.revokeObjectURL(url),1500)
}
export function bindSettings(ctx,{fields,tags,owner}) {
 bindInstall()
 const form=document.querySelector('#company-form')
 const changes=owner?bindSegmentFields(form,ctx.org,fields):null
 bindForm(form,async data=>{
  const params={p_org:ctx.org.id,p_responsible:data.get('responsible').trim(),p_name:owner?data.get('name').trim():null,p_segment:data.get('segment'),p_phone:owner?phone(data.get('phone')):null}
  async function save(method,selection) {
   await rpc(method,{...params,...selection})
   await ctx.refresh()
   toast('Informações atualizadas.')
   await ctx.reload()
  }
  if(owner&&params.p_segment!==ctx.org.segment) {
   return confirmSegmentChange(ctx.org.segment,params.p_segment,fields,save)
  }
  const selection=changes?.(data)
  await save(selection?'update_segment_fields':'update_settings',selection)
 })
 document.querySelector('#theme-choice select').onchange=event=>ctx.theme(event.target.value)
 if(owner) {
  document.querySelector('#new-field').onclick=()=>editorField(ctx)
  for(const field of fields) document.querySelector('[data-field="'+field.id+'"]').onclick=()=>editorField(ctx,field)
  document.querySelector('#export-data').onclick=async event=>{
   const target=event.currentTarget
   target.disabled=true
   try {await exportCustomers(ctx.org.id);toast('Exportação preparada.')}
   catch(error){toast(error.message)}
   finally{target.disabled=false}
  }
 }
 document.querySelector('#new-tag').onclick=()=>editorTag(ctx)
 for(const tag of tags) {
  document.querySelector('[data-tag="'+tag.id+'"]').onclick=()=>editorTag(ctx,tag)
  document.querySelector('[data-delete-tag="'+tag.id+'"]').onclick=()=>confirmAction('Excluir tag','A tag será removida dos clientes associados.',async()=>{
   await rows(table('tags').delete().eq('organization_id',ctx.org.id).eq('id',tag.id).select('id').single())
   toast('Tag excluída.')
   ctx.reload()
  })
 }
 bindForm(document.querySelector('#password-form'),async data=>{
  if(data.get('password')!==data.get('confirmation')) throw new Error('As senhas precisam ser iguais.')
  await rows(supabase.auth.signInWithPassword({email:ctx.session.user.email,password:data.get('current')}))
  await rows(supabase.auth.updateUser({password:data.get('password')}))
  document.querySelector('#password-form')?.reset()
  toast('Senha atualizada.')
 })
 document.querySelector('#delete-account').onclick=()=>confirmAction('Excluir conta permanentemente','A conta, suas permissões e os registros das empresas que você possui serão excluídos.',async data=>{
  await rpc('delete_account',{p_confirmation:data.get('confirmation')})
  await supabase.auth.signOut({scope:'local'})
  await ctx.refresh()
  toast('Conta excluída.')
  ctx.go('/')
 },true)
}
