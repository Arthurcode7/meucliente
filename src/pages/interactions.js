import { heading,button,link,input,area,select,formError,empty,popup,closePopup,confirmAction,toast } from '../components/ui.js'
import { escape as e,localDate,formatDate,statuses,money,decimal } from '../utils/data.js'
import { rows,scoped,table,rpc } from '../services/supabase.js'
const path='/app/atendimentos'
const size=20
export function historyList(list) {
 return list.length?`<ul class="record-list history-list">${list.map(item=>`<li><div class="history-info"><strong>${e(item.title)}</strong><small>${formatDate(item.occurred_on)}${item.customers?' · '+e(item.customers.name):''}</small><div class="tags"><span class="pill">${statuses[item.status]}</span>${item.amount!=null?`<span>${money(item.amount)}</span>`:''}</div>${item.description?`<p class="prewrap">${e(item.description)}</p>`:''}${item.notes?`<p class="prewrap"><strong>Observações</strong> ${e(item.notes)}</p>`:''}</div><div class="actions">${button('Editar','button secondary','pencil',`type="button" data-edit-interaction="${item.id}"`)}${button('Excluir','button danger-outline','trash-2',`type="button" data-delete-interaction="${item.id}"`)}</div></li>`).join('')}</ul>`:empty('Nenhum atendimento registrado','Os atendimentos aparecerão aqui em ordem de data.','calendar-days')
}
export async function interactions(ctx) {
 const page=Math.max(1,Math.min(100000,parseInt(ctx.query.get('pagina'),10)||1))
 const list=await rows(scoped('interactions',ctx.org.id,'*,customers(id,name)').order('occurred_on',{ascending:false}).order('created_at',{ascending:false}).order('id').range((page-1)*size,page*size))
 return {list:list.slice(0,size),html:heading('Atendimentos','Acompanhe os serviços prestados e os retornos.',button('Registrar atendimento','button primary','plus','type="button" data-new-interaction'))+
 `<section class="panel">${historyList(list.slice(0,size))}<div class="pagination"><span>Página ${page}</span><div class="actions">${page>1?link(path+'?pagina='+(page-1),'Anterior','button secondary'):''}${list.length>size?link(path+'?pagina='+(page+1),'Próxima','button secondary'):''}</div></div></section>`}
}
function editInteraction(ctx,item={},customer=null) {
 const fixed=customer || item.customers
 const dialog=popup(item.id?'Editar atendimento':'Registrar atendimento',`<form class="stack">
 ${fixed?`<p>Cliente <strong>${e(fixed.name)}</strong></p>`:`<div class="stack" id="interaction-picker">${input('Pesquisar cliente','customer-query','',{placeholder:'Nome, telefone ou e-mail'})}<button type="button" class="button secondary" data-find-customer>Buscar cliente</button><div data-customer-options>${select('Cliente','customer_id',[['','Busque um cliente']], '',true)}</div></div>`}
 ${input('Título','title',item.title,{required:true})}${area('Descrição','description',item.description)}
 <div class="form-grid">${input('Data do atendimento','occurred_on',item.occurred_on??localDate(),{type:'date',required:true})}${input('Valor em reais (opcional)','amount',item.amount,{max:13,placeholder:'0,00',inputmode:'decimal'})}</div>
 ${select('Status','status',Object.entries(statuses),item.status??'done',true)}${area('Observações','notes',item.notes)}${formError}
 ${button('Salvar atendimento','button primary','check','type="submit"')}</form>`,async data=>{
  const title=data.get('title').trim()
  if(!title) throw new Error('Informe um título.')
  const payload={customer_id:fixed?.id??data.get('customer_id'),title,description:data.get('description').trim()||null,
   occurred_on:data.get('occurred_on'),amount:decimal(data.get('amount')),status:data.get('status'),notes:data.get('notes').trim()||null}
  if(item.id) await rows(table('interactions').update(payload).eq('organization_id',ctx.org.id).eq('id',item.id).select('id').single())
  else await rows(table('interactions').insert({...payload,organization_id:ctx.org.id}).select('id').single())
  closePopup()
  toast('Atendimento salvo.')
  if(ctx.query.has('novo')) ctx.go(path,{replace:true})
  else ctx.reload()
 })
 const search=dialog.querySelector('[data-find-customer]')
 if(search) {
  search.onclick=async()=>{
   search.disabled=true
   try {
    const term=dialog.querySelector('[name=customer-query]').value.trim()
    const found=await rpc('search_customers',{p_org:ctx.org.id,p_term:term,p_status:'active',p_tag:null,p_sort:'name',p_offset:0,p_limit:30})
    const options=search.closest('#interaction-picker')?.querySelector('[data-customer-options]')
    if(options) options.innerHTML=select('Cliente','customer_id',[['',found.length?'Selecione um cliente':'Nenhum cliente encontrado'],...found.map(c=>[c.id,c.name])],'',true)
   } catch(error){ toast(error.message) }
   finally {search.disabled=false}
  }
  dialog.querySelector('[name=customer-query]').onkeydown=event=>{
   if(event.key==='Enter'){event.preventDefault();search.click()}
  }
  search.click()
 }
}
export function bindHistory(ctx,list,customer=null) {
 document.querySelector('[data-new-interaction]').onclick=()=>editInteraction(ctx,{},customer)
 if(ctx.query.has('novo')) editInteraction(ctx,{},customer)
 for(const item of list) {
  document.querySelector('[data-edit-interaction="'+item.id+'"]').onclick=()=>editInteraction(ctx,item,customer)
  document.querySelector('[data-delete-interaction="'+item.id+'"]').onclick=()=>confirmAction('Excluir atendimento','Este atendimento será excluído permanentemente do histórico.',async()=>{
   await rows(table('interactions').delete().eq('organization_id',ctx.org.id).eq('id',item.id).select('id').single())
   toast('Atendimento excluído.')
   ctx.reload()
  })
 }
}
