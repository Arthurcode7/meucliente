import {link,heading,input,select,empty,icon,toast,popup,closePopup} from '../components/ui.js'
import {escape as e,formatDate,phone} from '../utils/data.js'
import {supabase,rows,scoped,rpc} from '../services/supabase.js'
import {states,brl,startCopy,fresh} from './model.js'
import {btn,request,documentView,listen,pdfAction,documents,shareFile,when} from './view.js'
import {pending,restore,recoveryKey} from './sync.js'
import {usageFor,usagePanel,fullQuotes,fullLinks} from './usage.js'

const owner=ctx=>ctx.org.owner_id===ctx.session.user.id
// Ao retornar do WhatsApp, atualizar somente a consulta ainda aberta.
const refresh=new WeakMap()
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState==='visible'&&!document.querySelector('dialog[open]'))refresh.get(root())?.()
})
function watch(ctx){
 refresh.set(root(),ctx.reload)
}
const path='/app/orcamentos'
const root=()=>document.querySelector('#quotes')
const url=id=>path+'?id='+id
const back=()=>link(path,'Orçamentos','text-link','chevron-left')
const wrap=(html,bind)=>({html:'<div id="quotes" class="stack">'+html+'</div>',bind})
const api=(ctx,a,data)=>request(a,data,ctx)
const list=data=>data.rows.map(x=>`<a class="q-row" data-route href="${url(x.id)}">
 <span><small>${x.number} · v${x.version} · ${formatDate(x.issued)}</small><strong>${e(x.client||'Sem cliente')}</strong>${e(x.title||'Sem descrição')}</span>
 <span><span class="pill" data-status="${x.status==='approved'?'done':x.status}">${states[x.status]}${x.archived?' · Arquivado':''}</span><strong>${brl(x.total)}</strong></span>${icon('chevron-right',16)}</a>`).join('')
export async function historyFor(ctx,box,customer){
 const data=await api(ctx,'list',{customer,archive:'all'})
 box.innerHTML=list(data)||'<p>Nenhum orçamento vinculado.</p>'
}
export async function findCustomers(ctx,term=''){
 return rpc('search_customers',{p_org:ctx.org.id,p_term:term,p_status:'active',p_tag:null,p_sort:'name',p_offset:0,p_limit:30})
}
function client(ctx,id){
 return rows(scoped('customers',ctx.org.id,'id,name,phone,email').eq('id',id).single())
}
export function assign(q,c){
 q.customer=c.id
 q.doc.client={name:c.name,phone:c.phone||''}

}
async function index(ctx){
 const f=Object.fromEntries(ctx.query)
 const offset=Math.max(0,Number(f.offset)||0),term=history.state?.quoteSearch||''
 const [data,local]=await Promise.all([api(ctx,'list',{offset,term,status:f.status||undefined,archive:f.archive||'no',customer:f.customer||undefined}),ctx.quotes?pending(ctx):[]])
 return wrap(heading('Orçamentos','',ctx.quotes&&!fullQuotes(ctx.usage)?link(path+'?new=1'+(f.customer?'&customer='+encodeURIComponent(f.customer):''),'Novo orçamento','button primary','plus'):'')+
 usagePanel(ctx.usage)+
 local.map(id=>link(path+'?resume='+encodeURIComponent(id),'Recuperar alterações locais · '+e(id.slice(0,8)),'button secondary')).join('')+
 `<form id="q-search" class="actions">
 ${input('Buscar','term',term,{placeholder:'Cliente, serviço ou número'})}
 ${select('Situação','status',[['','Todas'],...Object.entries(states).filter(([k])=>owner(ctx)||ctx.quotes||k!=='draft')],f.status)}
 <button type="submit" class="button primary">Pesquisar</button></form>
 <section class="panel"><div class="panel-heading"><h2>Histórico · ${data.count}</h2>
 ${f.customer?link(path,'Todos os clientes','text-link'):link(path+(f.archive?'':'?archive=yes'),f.archive?'Voltar aos ativos':'Arquivados','text-link')}</div>
 ${list(data)||empty('Nenhum orçamento',owner(ctx)?'Crie uma proposta ou revise os filtros.':'Confira os filtros ou consulte o responsável.','file-text')}
 <div class="actions">${offset?btn('prev','Anterior'):''}${offset+12<data.count?btn('next','Próxima'):''}</div></section>`,()=>{
  watch(ctx)
  const form=root().querySelector('form')
  function search(start){
   const params=new URLSearchParams(ctx.query)
   params.set('status',form.elements.status.value);params.set('offset',start)
   ctx.go(path+'?'+params,{state:{quoteSearch:form.elements.term.value}})
  }
  form.onsubmit=ev=>{ev.preventDefault();search(0)}
  form.elements.status.onchange=()=>search(0)
  listen(root(),a=>search(offset+(a==='prev'?-12:12)))
 })
}
const actions={notify:'Envio solicitado',save:'Rascunho salvo',issue:'Emitido',approve:'Aprovado',refuse:'Recusado',share:'Link gerado',revoke:'Link revogado',cancel:'Cancelado',archive:'Arquivamento alterado',superseded:'Substituído'}
// O segredo fica apenas na memória desta aba enquanto o contexto da empresa existir.
const links=new WeakMap()
export async function share(ctx,q,presencial=false,reuse=false){
 if(!reuse){
  if(!links.has(ctx.org))links.set(ctx.org,new Map())
  const {id,expires,token,canMail}=q
  links.get(ctx.org).set(id,{expires,token,canMail})
  await ctx.reload()
 }
 const url=location.origin+'/proposta#'+q.token
 const greeting=q.doc.client.name.trim().split(/\s+/)[0]
 const invitation=q.state==='pending'?'Confira os detalhes e aprove ou recuse pelo link':'Consulte sua cópia pelo link'
 const msg=encodeURIComponent(`Olá, ${greeting}! Seu orçamento ${q.number} está pronto.\n\nValor total: ${brl(q.total)}.\n${invitation}:\n${url}\n\nAtenciosamente, ${q.doc.company.name}.`)
 let number=''
 try{number=phone(q.doc.client.whats||q.doc.client.phone)?.slice(1)||''}catch{number=''}
 const dialog=popup('Compartilhar orçamento',`<div class="stack"><p>Quem tiver o link poderá ler e, se pendente, decidir. ${reuse?'Reenviar este link não consome a cota.':'Qualquer link anterior foi revogado.'} Expira em ${when(q.expires)} ou no vencimento da proposta pendente.</p>
 <label>Link individual<input readonly value="${url}"></label><div class="actions">${btn('copy','Copiar link',true)}
 <a class="button secondary" rel="noopener noreferrer" target="_blank" href="https://wa.me/${number}?text=${msg}">WhatsApp</a>
 <a class="button secondary" href="mailto:${encodeURIComponent(q.doc.client.email||'')}?subject=Orçamento&body=${msg}">Abrir e-mail</a>
 ${q.canMail&&q.doc.client.email?btn('notify','Enviar por e-mail'):''}
 ${navigator.share?btn('native','Compartilhar'):''}${q.state==='pending'?btn('local','Assinar presencialmente'):''}</div></div>`)
 // Remova o link e os destinos externos assim que o diálogo for fechado.
 const body=dialog.querySelector('.stack')
 dialog.addEventListener('close',()=>body.remove(),{once:true})
 listen(body,async a=>{
  if(a==='notify'&&confirm('Enviar este link para '+q.doc.client.email+'?')){
   const result=await api(ctx,'notify',{id:q.id,token:q.token})
   if(result.accepted){closePopup();toast('Envio aceito pelo provedor.')}
  }
  if(a==='copy'){
   try{await navigator.clipboard.writeText(url);toast('Link copiado.')}
   catch{dialog.querySelector('input').select();toast('Selecione Copiar no menu do dispositivo.')}
  }
  if(a==='native')await navigator.share({title:'Orçamento',url})
  if(a==='local'&&confirm('Para proteger seus dados, sua sessão será encerrada neste navegador. Entregue o aparelho apenas quando o orçamento abrir. Continuar?')){
   await rows(supabase.auth.signOut({scope:'local'}))
   closePopup();location.replace(url.replace('/proposta#','/proposta?presencial=1#'))
  }
 })
 if(presencial)dialog.querySelector('[data-do=local]').click()
}
function detail(ctx,q){
 const active=!q.archived
 const canShare=active&&ctx.links&&['pending','approved'].includes(q.state)
 const hasLink=canShare&&q.expires&&Date.parse(q.expires)>Date.now()
 const saved=links.get(ctx.org)?.get(q.id)
 const reuse=hasLink&&saved?.expires===q.expires
 const controls=`${canShare&&(reuse||!fullLinks(ctx.usage))&&q.state==='pending'?btn('local','Assinar presencialmente',true,'pen-line'):''}
 ${documents}
 ${reuse?btn('reuse','Compartilhar link existente',false,'share-2'):''}
 ${canShare&&!fullLinks(ctx.usage)?btn('share',hasLink?'Gerar novo link':q.state==='pending'?'Gerar link de aprovação':'Link do cliente',false,'share-2') :''}
 ${q.state==='pending'?btn('refresh','Atualizar situação',false):''}
 ${q.expires&&(owner(ctx)||ctx.links)?btn('revoke','Revogar link'):''}
 ${!owner(ctx)||!ctx.writable?(q.state==='draft'&&ctx.quotes?link(url(q.id),'Editar rascunho','button secondary'):''):`
 <details><summary>Mais ações</summary><div class="actions">
 ${q.state==='draft'&&active?link(url(q.id),'Editar rascunho','button secondary'):''}
 ${fullQuotes(ctx.usage)?'':btn('copy','Duplicar')}
 ${q.state!=='draft'?btn('version',q.state==='approved'?'Nova versão':'Editar em nova versão'):''}
 ${['draft','pending','expired'].includes(q.state)?btn('cancel','Cancelar orçamento'):''}${btn('archive',active?'Arquivar':'Restaurar')}</div></details>`}`
 return wrap(back()+usagePanel(ctx.usage,true)+`<div class="actions">${controls}</div>${hasLink?`<p>Link gerado · expira em ${when(q.expires)}${q.state==='pending'?' ou no vencimento do orçamento':''}.</p>`:''}${documentView(q)}${q.costs&&[q.costs.materials,q.costs.labor,q.costs.other].some(Boolean)?'<details class="panel q-costs"><summary>Custos e lucro</summary><div id="q-estimate"></div></details>':''}${q.events.length?`<details class="panel"><summary>Histórico de versões</summary>${q.events.map(x=>`<p>v${x.version} · ${actions[x.action]} · ${when(x.time)}</p>`).join('')}</details>`:''}`,()=>{
  if(q.state==='pending'&&!q.archived)watch(ctx)
  const panel=root().querySelector('.q-costs')
  if(panel)panel.ontoggle=async()=>{
   if(!panel.open)return
   const {showEstimate}=await import('./costs.js')
   showEstimate(s=>panel.querySelector(s),q.costs,q.total)
  }
  listen(root(),async a=>{
   if(a==='refresh')return ctx.reload()
   if(reuse&&(a==='reuse'||a==='local'))return share(ctx,{...q,...saved},a==='local',true)
   if(a==='file')return shareFile(q)
   if(['pdf','preview','print'].includes(a))return pdfAction(a,q)
   if(['copy','version'].includes(a)){
    if(a==='version'&&!confirm('Criar uma versão sem assinaturas? A versão pendente será cancelada.'))return
    const id=crypto.randomUUID(),doc=startCopy(q.doc)
    if(doc.photos.length>ctx.usage.photoLimit){
     if(!confirm('Manter apenas as primeiras '+ctx.usage.photoLimit+' fotos na nova cópia? O original continuará completo.'))return
     doc.photos=doc.photos.slice(0,ctx.usage.photoLimit)
    }
    await api(ctx,'save',{id,doc,costs:q.costs||undefined,revision:0,customer:q.customer,source:a==='version'?q.id:undefined})
    return ctx.go(url(id))
   }
   if((!['local','share'].includes(a)||q.expires)&&!confirm('Confirmar a ação? Qualquer link anterior deixará de funcionar.'))return
   const updated=await api(ctx,a==='local'?'share':a,{id:q.id,revision:q.revision})
   if(a==='share'||a==='local')return share(ctx,updated,a==='local')
   await ctx.reload()
  })
 })
}
export async function quotes(ctx){
 const f=Object.fromEntries(ctx.query)
 if(!owner(ctx)&&!ctx.quotes&&!ctx.links)return wrap('<p class="panel">Peça acesso aos orçamentos ao responsável da empresa.</p>')
 ctx.usage=await usageFor(ctx)
 if(f.new&&!f.id&&fullQuotes(ctx.usage))return index(ctx)
 if(!ctx.quotes&&!f.id)return index(ctx)
 if(!f.id&&!f.new&&!f.resume)return index(ctx)
 let q=f.id?await api(ctx,'get',{id:f.id}):null
 if(q&&!ctx.usage.costs)delete q.costs
 if(q&&(!ctx.quotes||q.state!=='draft'||q.archived||f.view))return detail(ctx,q)
 const {editor}=await import('./editor.js')
 const secret=await recoveryKey(ctx)
 const cached=await restore(ctx,f.resume||q?.id,secret)
 if(f.resume&&!cached)throw Error('A cópia local expirou. Consulte o histórico.')
 if(cached){
  if(!q&&cached.revision)q=await api(ctx,'get',{id:cached.id})
  if(q&&q.revision!==cached.revision){
   if(confirm('A versão no servidor mudou. Recuperar a edição local como novo rascunho sem assinaturas?')){
    delete cached.doc.companySign
    q={id:crypto.randomUUID(),doc:cached.doc,costs:cached.costs,customer:cached.customer,version:1,revision:0,local:true,state:'draft',recoveredFrom:cached.id}
   }else if(q.state!=='draft'||q.archived)return detail(ctx,q)
  }else q=cached
 }
 if(!q){
  q={id:crypto.randomUUID(),doc:fresh(ctx),version:1,state:'draft',revision:0,customer:null}
  if(f.customer)assign(q,await client(ctx,f.customer))
 }
 if(!ctx.usage.costs)delete q.costs
 return wrap(back()+usagePanel(ctx.usage,true)+'<div id="q-work"></div>',()=>editor(ctx,q,secret))
}
