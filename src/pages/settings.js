import {installOption,bindInstall} from '../pwa.js'
import { bindSegmentFields,confirmSegmentChange } from './segment-fields.js'
import { heading,input,area,select,button,formError,bindForm,toast,popup,closePopup,confirmAction,empty } from '../components/ui.js'
import { escape as e,segments,types,phone,csv,display,localDate } from '../utils/data.js'
import { supabase,rpc,rows,scoped,table } from '../services/supabase.js'
import { getFields,tagChip } from './customers.js'
import { plans } from '../config/plans.js'
import { price,subscriptionPanel } from './plans.js'
import {usageFor,usagePanel} from '../quotes/usage.js'

export async function settings(ctx) {
 const org=ctx.org
 const owner=org.owner_id===ctx.session.user.id
 const [fields,tags,subscription,usage,admin]=await Promise.all([
  getFields(org.id),rows(scoped('tags',org.id).order('name')),
  rows(scoped('subscriptions',org.id,'plan,status,customer_limit,paid_until').single()),
  owner?usageFor(ctx):null,rpc('is_super_admin',{})
 ])
 return {fields,tags,owner,html:heading('Configurações','Gerencie sua empresa, suas preferências e seus dados.')+
 `<div class="settings-grid">
 ${admin?'<section class="panel settings-panel"><h2>Administração do MeuCliente</h2><a href="/app/admin" data-route class="button primary">Abrir painel administrativo</a></section>':''}
 ${owner?`<details class="panel settings-panel"><summary>Localização da empresa</summary><form id="location-form" class="stack">
 ${input('Cidade','city',org.city??'',{max:100})}${input('Bairro','district',org.district??'',{max:100})}${input('UF','uf',org.uf??'',{max:2})}
 ${formError}<button class="button secondary" type="submit">Salvar localização</button></form></details>`:''}
 ${subscriptionPanel(subscription,owner,ctx.writable,usage?usagePanel(usage):'',ctx.query.has('planos'))}
 ${owner?'<div class="panel settings-panel" id="team-settings"></div>':''}
 <div id="device-settings"></div>
 <section class="panel settings-panel"><h2>Empresa e perfil</h2><form id="company-form" class="stack">
 ${input('Nome do responsável','responsible',ctx.profile?.name,{required:true})}
 ${owner?input('Empresa','name',org.name,{required:true})+select('Segmento','segment',segments.map(value=>[value,value]),org.segment)+'<button type="button" class="button secondary" id="review-fields" aria-controls="segment-fields" aria-expanded="false">Revisar campos do segmento</button><div id="segment-fields" aria-live="polite" hidden></div>'+input('Telefone comercial','phone',org.phone,{type:'tel',max:40}):`<p>${e(org.name)} · ${e(org.segment)}</p>`}
 ${input('E-mail da conta','email',ctx.session.user.email,{type:'email',max:254}).replace('<input','<input readonly')}
 ${formError}${button('Salvar informações','button primary','','type="submit"')}</form></section>
 <section class="panel settings-panel"><h2>Aparência</h2><div id="theme-choice">${select('Tema da interface','theme',[['system','Seguir o dispositivo'],['light','Claro'],['dark','Escuro']],ctx.theme())}</div>${installOption()}<hr><h2>Exportação</h2><p>Baixe seus clientes ativos e arquivados com os campos personalizados.</p>${owner?button('Exportar clientes em CSV','button secondary','download','type="button" id="export-data"'):'<p>A exportação está disponível para o responsável pela empresa.</p>'}</section>
 <section class="panel settings-panel"><div class="inline-heading"><h2>Campos personalizados</h2>${owner?button('Novo campo','button secondary','plus','type="button" id="new-field"'):''}</div><p>Evite guardar CPF, informações médicas ou outros dados sensíveis.</p>
 ${fields.length?`<ul class="settings-list">${fields.map(field=>`<li><div><strong>${e(field.name)}</strong><small>${types[field.type]} · ${field.active?'Ativo':'Inativo'}${field.required?' · Obrigatório':''}</small></div>${owner?button('Editar','button secondary','pencil',`type="button" data-field="${field.id}"`):''}</li>`).join('')}</ul>`:empty('Nenhum campo personalizado','','sliders-horizontal')}</section>
 <section class="panel settings-panel"><div class="inline-heading"><h2>Tags</h2>${ctx.crm?button('Nova tag','button secondary','plus','type="button" id="new-tag"'):''}</div>
 ${tags.length?`<ul class="settings-list">${tags.map(tag=>`<li>${tagChip(tag)}${ctx.crm?`<div class="actions">${button('Editar','button secondary','pencil',`type="button" data-tag="${tag.id}"`)}${button('Excluir','button danger-outline','trash-2',`type="button" data-delete-tag="${tag.id}"`)}</div>`:''}</li>`).join('')}</ul>`:empty('Nenhuma tag cadastrada','','tags')}</section>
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
 if(owner)bindForm(document.querySelector('#location-form'),async data=>{
  await rpc('set_business_location',{org:ctx.org.id,city:data.get('city').trim(),district:data.get('district').trim(),uf:data.get('uf').trim().toUpperCase()})
  await ctx.refresh()
  toast('Localização atualizada.')
 })
 bindInstall()
 const devices=document.querySelector('#device-settings')
 import('./devices.js').then(m=>{if(devices.isConnected)return m.bindDevices(ctx)}).catch(()=>{devices.textContent='Recarregue a página para consultar os dispositivos.'})
 if(owner){
  const team=document.querySelector('#team-settings')
  import('./team.js').then(m=>{if(team.isConnected)return m.bindTeam(ctx)}).catch(()=>{team.textContent='Recarregue a página para consultar a equipe.'})
  bindCheckout(ctx)
 }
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
 if(ctx.crm)document.querySelector('#new-tag').onclick=()=>editorTag(ctx)
 for(const tag of ctx.crm?tags:[]) {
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
  if(!await rpc('register_session',{}))throw Error('Entre na conta novamente para atualizar a senha.')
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

export async function restricted(ctx,state){
 const owner=ctx.org.owner_id===ctx.session.user.id
 const sub=await rows(scoped('subscriptions',ctx.org.id,'plan').single())
 const plan=plans.find(p=>p.id===sub.plan)??plans[0]
 const titles={blocked:'Acesso bloqueado',cancelled:'Assinatura cancelada',scheduled:'Exclusão agendada',deleted:'Empresa desativada'}
 const warning=state.delete_at?'Data prevista para revisão da exclusão em '+new Date(state.delete_at).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})+'. ':''
 return {html:`<section class="panel stack" id="access-limit"><h1>${titles[state.status]}</h1>
 <p>${warning}Seus dados estão preservados. ${owner?'Baixe seus clientes antes da exclusão.':'Procure o responsável pela empresa.'}</p>
 <strong>${plan.name} · ${price(plan)}/mês</strong>
 ${owner?`<div class="actions">${state.status==='deleted'?'':`<button class="button primary" data-checkout="${plan.id}">Pagar com Pix</button>`}
 <button class="button secondary" id="export-data">Exportar clientes em CSV</button></div>`:''}
 <a class="text-link" href="mailto:arthurggmaxx@gmail.com">Falar com o suporte</a></section>`,bind(){
  if(!owner)return
  bindCheckout(ctx)
  document.querySelector('#export-data').onclick=()=>exportCustomers(ctx.org.id).catch(err=>toast(err.message))
 }}
}

// Uma chave por confirmação. Repetir a tentativa mantém a mesma intenção de pagamento.
function bindCheckout(ctx){
 for(const control of document.querySelectorAll('[data-checkout]')){
  control.onclick=()=>{
   const plan=plans.find(p=>p.id===control.dataset.checkout)
   if(!plan)return
   const key=crypto.randomUUID()
   const dialog=popup('Assinatura via Pix',`<section class="stack plan-checkout">
    <h3>${plan.name} · ${price(plan)}/mês</h3>
    <p>O acesso depende da confirmação do pagamento. A renovação é manual, sem débito automático.</p>
    <div class="stack" data-invoice></div>
    <p role="status"></p>
    <button type="button" class="button primary" data-request>Gerar Pix</button>
   </section>`)
   const box=dialog.querySelector('.plan-checkout')
   const status=box.querySelector('[role=status]')
   const invoice=box.querySelector('[data-invoice]')
   const submit=box.querySelector('[data-request]')
   const controller=new AbortController()
   dialog.addEventListener('close',()=>{controller.abort();box.remove()},{once:true})
   let paymentId=''
   submit.onclick=async()=>{
    if(submit.disabled)return
    submit.disabled=true
    status.textContent=paymentId?'Consultando pagamento…':'Gerando Pix…'
    try{
     const {data:{session}}=await supabase.auth.getSession()
     if(!session||session.user.id!==ctx.session.user.id){status.textContent='Entre na conta novamente.';return}
     const auth={Authorization:'Bearer '+session.access_token}
     const response=await fetch(paymentId?'/pagamentos/'+paymentId:'/pagamentos/pix',{
      ...(paymentId?{headers:auth}:{method:'POST',headers:{...auth,'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify({plan:plan.id})}),
      signal:controller.signal,cache:'no-store',redirect:'error'
     })
     const data=await response.json().catch(()=>null)
     if(!box.isConnected)return
     if(!response.ok||!data){
      status.textContent=typeof data?.error==='string'?data.error:'Pix indisponível. Tente novamente mais tarde.'
      return
     }
     if(data.plan!==plan.id||data.amountCents!==plan.cents||data.currency!=='BRL'||!/^[\da-f-]{36}$/i.test(data.id)||!['sandbox','production'].includes(data.mode))throw Error()
     if(data.mode==='sandbox'){
      status.textContent='Ambiente de testes. Não faça pagamentos. Nenhuma assinatura será ativada.'
      submit.hidden=true
      return
     }
     if(data.status==='approved'){
      invoice.replaceChildren()
      submit.hidden=true
      status.textContent='Pix aprovado. Atualizando a assinatura…'
      try{sessionStorage.removeItem('meucliente.plan')}catch{ /* Preferência opcional. */ }
      await ctx.refresh()
      await ctx.reload()
      if(box.isConnected)status.textContent='Pagamento confirmado. Confira a vigência nas configurações.'
      return
     }
     if(data.status==='creating'){
      status.textContent='Cobrança em preparação. Tente novamente em instantes.'
      paymentId=''
      submit.textContent='Tentar novamente'
      return
     }
     if(!['pending','in_process','authorized'].includes(data.status)||Date.parse(data.expiresAt)<=Date.now()){
      invoice.replaceChildren()
      submit.hidden=true
      status.textContent='Este Pix não pode mais ser pago. Confira sua assinatura antes de gerar outra cobrança.'
      return
     }
     paymentId=data.id
     submit.textContent='Consultar pagamento'
     status.textContent='Aguardando confirmação do Pix.'
     if(data.pix?.copyPaste){
      invoice.innerHTML='<img alt="QR Code para pagar com Pix"><label>Pix copia e cola<textarea readonly></textarea></label><button type="button" class="button secondary">Copiar código Pix</button>'
      const image=invoice.querySelector('img')
      if(data.pix.qrCodeBase64)image.src='data:image/png;base64,'+data.pix.qrCodeBase64
      else image.remove()
      const code=invoice.querySelector('textarea')
      code.value=data.pix.copyPaste
      invoice.querySelector('button').onclick=async()=>{
       try{await navigator.clipboard.writeText(code.value);status.textContent='Código Pix copiado.'}
       catch{code.select();status.textContent='Use a opção Copiar no seu aparelho.'}
      }
     }
    }catch{
     status.textContent='Não foi possível confirmar a situação. Confira a conexão e tente novamente.'
    }finally{submit.disabled=false}
   }
  }
 }
}
