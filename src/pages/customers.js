import { heading,button,link,input,area,select,bindForm,formError,empty,confirmAction,toast,icon } from '../components/ui.js'
import { escape as e,phone,formatDate,display,customNumber } from '../utils/data.js'
import { rpc,rows,scoped,table } from '../services/supabase.js'
import { avatar,customerRef } from './dashboard.js'
import { historyList,bindHistory } from './interactions.js'
const pageSize=20
const customerPath='/app/clientes'
// Só a referência vai para o histórico. Termos podem conter dados pessoais.
const searches=new Map()
export function clearCustomerSearch() { searches.clear() }
const statusLabel=status=>status==='archived'?'Arquivado':'Ativo'
export const tagChip=tag=>`<span class="tag" title="${e(tag.name)}"><svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="4" fill="${e(tag.color)}"/></svg>${e(tag.name)}</span>`
const getTags=org=>rows(scoped('tags',org).order('name'))
export const getFields=org=>rows(scoped('custom_field_definitions',org).order('position').order('id'))
function readFilters(query) {
 const allowed=(key,values,fallback)=>values.includes(query.get(key))?query.get(key):fallback
 return { status:allowed('status',['active','archived','all'],'active'),tag:/^[a-f0-9-]{36}$/i.test(query.get('tag')??'')?query.get('tag'):'',sort:allowed('sort',['newest','oldest','name'],'newest'),page:Math.max(1,Math.min(100000,parseInt(query.get('page'),10)||1)) }
}
export async function customers(ctx) {
 const org=ctx.org.id
 const filters=readFilters(ctx.query)
 const {status,tag,sort,page}=filters
 const q=searches.get(history.state?.customerSearch)??''
 const [list,tags]=await Promise.all([
  rpc('search_customers',{p_org:org,p_term:q,p_status:status==='all'?null:status,p_tag:tag||null,p_sort:sort,p_offset:(page-1)*pageSize,p_limit:pageSize+1}),
  getTags(org)
 ])
 const visible=list.slice(0,pageSize)
 const associations=visible.length ? await rows(scoped('customer_tags',org,'customer_id,tags(name,color)').in('customer_id',visible.map(item=>item.id))) : []
 const pageLink=position=>customerPath+'?'+new URLSearchParams({...filters,page:position})
 return heading('Clientes','Consulte e organize os contatos da sua empresa.',link(customerPath+'/novo','Novo cliente','button primary','plus'))+
 `<section class="panel"><form id="customer-filters" class="filters" role="search" aria-label="Clientes">
 ${input('Pesquisar','q',q,{placeholder:'Nome, telefone, e-mail ou tag'})}
 ${select('Status','status',[['active','Ativos'],['archived','Arquivados'],['all','Todos']],status)}
 ${select('Tag','tag',[['','Todas as tags'],...tags.map(item=>[item.id,item.name])],tag)}
 ${select('Ordenar','sort',[['newest','Mais recentes'],['oldest','Mais antigos'],['name','Nome (A–Z)']],sort)}
 ${button('Buscar','button secondary','search','type="submit"')}</form>
 ${visible.length?`<div class="customer-table" role="table" aria-label="Clientes">
 <div class="customer-columns" role="row">
  <span role="columnheader">Cliente</span><span role="columnheader">Telefone</span>
  <span role="columnheader">Tags</span><span role="columnheader">Status</span>
 </div>${visible.map(customer=>`<div class="customer-row" role="row">
  <div role="cell">${customerRef(customer)}${customer.email?`<small>${e(customer.email)}</small>`:''}</div>
  <span role="cell">${e(customer.phone||'—')}</span>
  <div role="cell" class="tags">${associations.filter(item=>item.customer_id===customer.id&&item.tags).map(item=>tagChip(item.tags)).join('')||'—'}</div>
  <span role="cell" class="pill" data-status="${e(customer.status)}">${statusLabel(customer.status)}</span></div>`).join('')}</div>`:empty('Nenhum cliente encontrado','Altere os filtros ou cadastre um cliente.','users-round')}
 <div class="pagination"><span>Página ${page}</span><div class="actions">${page>1?link(e(pageLink(page-1)),'Anterior','button secondary'):''}${list.length>pageSize?link(e(pageLink(page+1)),'Próxima','button secondary'):''}</div></div></section>`
}
export function bindCustomers(ctx) {
 const form=document.querySelector('#customer-filters')
 form.onsubmit=event=>{
  event.preventDefault()
  const data=new FormData(form)
  const term=data.get('q').trim().slice(0,160)
  data.delete('q')
  const state={}
  if(term) {
   state.customerSearch=crypto.randomUUID()
   searches.set(state.customerSearch,term)
   if(searches.size>50) searches.delete(searches.keys().next().value)
  }
  ctx.go(customerPath+'?'+new URLSearchParams(data),{state})
 }
}
const getCustomer=async(org,id)=>{
 const customer=await rows(scoped('customers',org).eq('id',id).maybeSingle())
 if(!customer) throw new Error('Cliente indisponível.')
 return customer
}
const fieldInput=(definition,value)=>{
 const {id,type,required,options}=definition
 const label=e(definition.name)+(required?' *':'')
 const key='field-'+id
 if(type==='long') return area(label,key,value).replace('<textarea','<textarea '+(required?'required ':''))
 if(type==='select'||type==='boolean') {
  const list=type==='select'?options.map(option=>[option,option]):[['true','Sim'],['false','Não']]
  if(type==='select' && value!=null && !options.includes(value)) list.push([value,value+' (opção anterior)'])
  return select(label,key,[['','Selecione'],...list],value??'',required)
 }
 if(type==='number') return `<label>${label}<input type="number" step="any" name="${key}" value="${e(value)}" ${required?'required':''}></label>`
 return input(label,key,value,{type:type==='date'?'date':'text',required,max:240})
}
export async function customerEditor(ctx,id) {
 const org=ctx.org.id
 const [customer,fields,tags,values,links]=await Promise.all([
  id?getCustomer(org,id):{},getFields(org),getTags(org),
  id?rows(scoped('custom_field_values',org).eq('customer_id',id)):[],
  id?rows(scoped('customer_tags',org,'tag_id').eq('customer_id',id)):[]
 ])
 const active=fields.filter(field=>field.active)
 const map=new Map(values.map(item=>[item.definition_id,item.value]))
 const back=id?customerPath+'/'+id:customerPath
 return { active,updatedAt:customer.updated_at??null,html:heading(id?'Editar cliente':'Novo cliente','Preencha as informações que você usa no atendimento.',link(back,'Voltar','button secondary'))+
 `<form id="customer-editor" class="panel stack editor"><h2>Informações principais</h2><div class="form-grid">
 ${input('Nome completo','name',customer.name,{required:true})}${input('Telefone','phone',customer.phone,{type:'tel',max:40,placeholder:'+55 11 90000-0000'})}
 ${input('E-mail (opcional)','email',customer.email,{type:'email',max:254})}</div>
 ${area('Observações','notes',customer.notes)}
 ${active.length?`<fieldset><legend>Campos personalizados</legend><div class="form-grid">${active.map(field=>fieldInput(field,map.get(field.id))).join('')}</div></fieldset>`:''}
 ${tags.length?`<fieldset><legend>Tags</legend><div class="tags">${tags.map(tag=>`<label class="check"><input name="tags" type="checkbox" value="${tag.id}" ${links.some(item=>item.tag_id===tag.id)?'checked':''}>${tagChip(tag)}</label>`).join('')}</div></fieldset>`:''}
 ${formError}<div class="actions">${button('Salvar cliente','button primary','check','type="submit"')}</div></form>` }
}
export function bindCustomerEditor(ctx,id,{active,updatedAt}) {
 bindForm(document.querySelector('#customer-editor'),async data=>{
  const values={}
  for(const field of active) {
   const raw=data.get('field-'+field.id)?.trim()
   if(!raw && field.required) throw new Error('Preencha o campo '+field.name+'.')
   if(raw) {
    values[field.id]=field.type==='number'?customNumber(raw,field.name):field.type==='boolean'?raw==='true':raw
   }
  }
  if(!data.get('name').trim()) throw new Error('Informe o nome completo.')
  const saved=await rpc('save_customer',{p_org:ctx.org.id,p_id:id,p_name:data.get('name'),p_phone:phone(data.get('phone')),p_email:data.get('email').trim()||null,p_notes:data.get('notes').trim()||null,p_values:values,p_tags:data.getAll('tags'),p_updated_at:updatedAt})
  toast('Cliente salvo.')
  ctx.go(customerPath+'/'+saved)
 })
}
export async function customerProfile(ctx,id) {
 const org=ctx.org.id
 const page=Math.max(1,Math.min(100000,parseInt(ctx.query.get('historico'),10)||1))
 const [customer,fields,values,links,history,last]=await Promise.all([
  getCustomer(org,id),getFields(org),rows(scoped('custom_field_values',org).eq('customer_id',id)),
  rows(scoped('customer_tags',org,'tags(name,color)').eq('customer_id',id)),
  rows(scoped('interactions',org).eq('customer_id',id).order('occurred_on',{ascending:false}).order('created_at',{ascending:false}).order('id').range((page-1)*pageSize,page*pageSize)),
  rows(scoped('interactions',org,'occurred_on').eq('customer_id',id).eq('status','done').order('occurred_on',{ascending:false}).limit(1))
 ])
 const valuesById=new Map(values.map(item=>[item.definition_id,item.value]))
 const visibleFields=fields.filter(field=>field.active||valuesById.has(field.id))
 const archived=customer.status==='archived'
 return { customer,history:history.slice(0,pageSize),html:`<div class="back">${link(customerPath,icon('chevron-left',16)+' Clientes','text-link')}</div>`+
 heading(avatar(customer.name)+e(customer.name),`<span class="pill" data-status="${e(customer.status)}">${statusLabel(customer.status)}</span>`,link(customerPath+'/'+id+'/editar','Editar cliente','button primary','pencil')+(customer.phone?`<a class="button secondary" href="https://wa.me/${e(customer.phone.slice(1))}" target="_blank" rel="noopener noreferrer">${icon('message-circle',17)} WhatsApp</a>`:''))+
 `<div class="dashboard-grid profile-grid"><section class="panel"><div class="panel-heading"><h2>Informações</h2></div><dl class="details">
 <div><dt>Telefone</dt><dd>${e(customer.phone||'—')}</dd></div><div><dt>E-mail</dt><dd>${e(customer.email||'—')}</dd></div>
 <div><dt>Cadastro</dt><dd>${formatDate(customer.created_at)}</dd></div><div><dt>Última atualização</dt><dd>${formatDate(customer.updated_at)}</dd></div><div><dt>Último atendimento concluído</dt><dd>${formatDate(last[0]?.occurred_on)}</dd></div></dl>
 <div class="profile-content"><h3>Tags</h3><div class="tags">${links.map(item=>item.tags?tagChip(item.tags):'').join('')||'—'}</div><h3>Observações</h3><p class="prewrap">${e(customer.notes||'—')}</p></div>
 ${visibleFields.length?`<div class="panel-heading"><h2>Campos personalizados</h2></div><dl class="details">${visibleFields.map(field=>`<div><dt>${e(field.name)}${field.active?'':' (inativo)'}</dt><dd class="prewrap">${e(field.type==='date'?formatDate(valuesById.get(field.id)):display(valuesById.get(field.id)))}</dd></div>`).join('')}</dl>`:''}
 <div class="panel-actions actions">${button(archived?'Restaurar':'Arquivar','button secondary',archived?'archive-restore':'archive','type="button" id="archive-customer"')}${button('Excluir','button danger-outline','trash-2','type="button" id="delete-customer"')}</div></section>
 <section class="panel"><div class="panel-heading"><h2>Orçamentos</h2><div class="actions">${link('/app/orcamentos?customer='+id+'&archive=all','Ver histórico','button secondary')}${archived?'':link('/app/orcamentos?new=1&customer='+id,'Novo orçamento','button primary')}</div></div><div id="quote-history"></div></section>
 <section class="panel"><div class="panel-heading"><h2>Histórico de atendimentos</h2>${button('Registrar','button secondary','plus','type="button" data-new-interaction')}</div>${historyList(history.slice(0,pageSize))}
 ${page>1||history.length>pageSize?`<div class="pagination"><span>Página ${page}</span><div class="actions">${page>1?link(customerPath+'/'+id+'?historico='+(page-1),'Anterior','button secondary'):''}${history.length>pageSize?link(customerPath+'/'+id+'?historico='+(page+1),'Próxima','button secondary'):''}</div></div>`:''}</section></div>` }
}
export function bindCustomerProfile(ctx,{customer,history}) {
 const box=document.querySelector('#quote-history')
 if(!ctx.quotes&&ctx.org.owner_id!==ctx.session.user.id)box.closest('section').remove()
 else import('../quotes/page.js').then(mod=>mod.historyFor(ctx,box,customer.id)).catch(()=>{box.textContent='Use Ver histórico para tentar novamente.'})
 bindHistory(ctx,history,customer)
 const {id,status}=customer
 document.querySelector('#archive-customer').onclick=async event=>{
  const target=event.currentTarget
  target.disabled=true
  try {
   await rows(table('customers').update({status:status==='archived'?'active':'archived'}).eq('organization_id',ctx.org.id).eq('id',id).select('id').single())
   toast(status==='archived'?'Cliente restaurado.':'Cliente arquivado.')
   ctx.reload()
  } catch(error) {toast(error.message);target.disabled=false}
 }
 document.querySelector('#delete-customer').onclick=()=>confirmAction('Excluir cliente','O cliente, seus campos, suas tags vinculadas e seu histórico serão excluídos permanentemente.',async()=>{
  await rows(table('customers').delete().eq('organization_id',ctx.org.id).eq('id',id).select('id').single())
  toast('Cliente excluído.')
  ctx.go(customerPath)
 })
}
