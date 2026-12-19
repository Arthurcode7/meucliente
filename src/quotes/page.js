import {link,heading,input,select,empty,icon,toast,popup,closePopup} from '../components/ui.js'
import {escape as e,formatDate,phone} from '../utils/data.js'
import {supabase,rows,scoped,rpc} from '../services/supabase.js'
import {states,brl,decimal,fresh} from './model.js'
import {btn,request,documentView,listen,pdfActions,pdfAction,when} from './view.js'
import {pending,restore,recoveryKey} from './sync.js'

const path='/app/orcamentos'
const root=()=>document.querySelector('#quotes')
const url=id=>path+'?id='+id
const back=()=>link(path,'Orçamentos','text-link','chevron-left')
const wrap=(html,bind)=>({html:'<div id="quotes" class="stack">'+html+'</div>',bind})
const api=(ctx,a,data)=>request(a,data,ctx)
const list=data=>data.rows.map(x=>`<a class="q-row" data-route href="${url(x.id)}">
 <span><small>${x.number} · v${x.version} · ${formatDate(x.issued)}</small><strong>${e(x.title||'Sem título')}</strong>${e(x.client||'Sem cliente')}</span>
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
 q.doc.client={name:c.name,email:c.email||'',phone:c.phone||'',whats:c.phone||''}
}
async function index(ctx){
 const f=Object.fromEntries(ctx.query)
 const p={offset:Math.max(0,Number(f.offset)||0)}
 for(const k of ['archive','status','customer','from','to','sort'])if(f[k])p[k]=f[k]
 for(const k of ['min','max'])if(f[k])p[k]=Number(decimal(f[k]))
 p.term=history.state?.quoteSearch||''
 const [data,local,selected]=await Promise.all([api(ctx,'list',p),pending(ctx),p.customer?client(ctx,p.customer):null])
 const stats=data.stats||{},count=Object.values(stats).reduce((n,x)=>n+x[0],0)
 const metric=(k,v,extra='')=>`<div class="panel"><small>${k}</small><strong>${v}</strong>${extra}</div>`
 const filters=`<form class="panel stack" id="q-search">
 <div class="actions">${input('Buscar por cliente, título ou número','term',p.term)}${select('Situação','status',[['','Todas'],...Object.entries(states)],p.status)}${select('Ordenar','sort',[['new','Mais recentes'],['old','Mais antigos'],['high','Maior valor'],['low','Menor valor']],p.sort)}
 <button type="submit" class="button primary">Pesquisar</button></div>
 <details ${selected||p.from||p.to||p.min||p.max?'open':''}><summary>Mais filtros</summary><div class="form-grid">
 ${input('Emissão de','from',p.from,{type:'date'})}${input('Até','to',p.to,{type:'date'})}
 ${input('Mínimo em reais','min',f.min,{inputmode:'decimal'})}${input('Máximo em reais','max',f.max,{inputmode:'decimal'})}
 ${select('Exibição','archive',[['no','Ativos'],['yes','Arquivados'],['all','Todos']],p.archive)}
 ${select('Cliente','customer',[['','Todos'],...(selected?[[selected.id,selected.name]]:[])],p.customer)}
 </div><div class="actions">${btn('lookup','Localizar cliente pelo texto da busca')}${link(path,'Limpar filtros','text-link')}</div></details></form>`
 return wrap(heading('Orçamentos','Acompanhe suas propostas e decisões.',link(path+'?settings=1','Personalizar','button secondary','settings')+link(path+'?new=1','Novo orçamento','button primary','plus'))+
 local.map(id=>link(path+'?resume='+id,'Recuperar alterações locais · '+id.slice(0,8),'button secondary')).join('')+
 `<div class="q-stats">${metric('Total de versões',count)}${['pending','approved','refused','expired'].map(k=>metric(states[k],stats[k]?.[0]||0,['pending','approved'].includes(k)?'<small>'+brl(stats[k]?.[1]||0)+'</small>':'')).join('')}</div>
 <small>Valores por versão, antes do filtro de situação. Aprovação não indica recebimento.</small>${filters}
 <section class="panel"><div class="panel-heading"><h2>Histórico · ${data.count}</h2></div>
 ${list(data)||empty('Nenhum orçamento','Crie uma proposta ou revise os filtros.','file-text')}
 <div class="actions">${p.offset?btn('prev','Anterior'):''}${p.offset+12<data.count?btn('next','Próxima'):''}</div></section>`,()=>{
  const form=root().querySelector('form')
  function search(offset){
   const params=new URLSearchParams(),state={}
   for(const [k,v] of new FormData(form)){
    if(k==='term')state.quoteSearch=v
    else if(v){if(['min','max'].includes(k))decimal(v);params.set(k,v)}
   }
   params.set('offset',offset)
   ctx.go(path+'?'+params,{state})
  }
  form.onsubmit=ev=>{ev.preventDefault();try{search(0)}catch(err){toast(err.message)}}
  listen(root(),async a=>{
   if(a!=='lookup')return search(p.offset+(a==='prev'?-12:12))
   const matches=await findCustomers(ctx,form.elements.term.value)
   form.elements.customer.replaceChildren(new Option('Todos',''),...matches.map(x=>new Option(x.name+' '+(x.phone||''),x.id)))
   form.elements.customer.selectedIndex=matches.length?1:0
   toast(matches.length?'Escolha o cliente e clique em Pesquisar.':'Nenhum cliente ativo encontrado.')
  })
 })
}
const actions={notify:'Envio solicitado',save:'Rascunho salvo',issue:'Emitido',approve:'Aprovado',refuse:'Recusado',share:'Link gerado',revoke:'Link revogado',cancel:'Cancelado',archive:'Arquivamento alterado',superseded:'Substituído'}
function share(ctx,q){
 const url=location.origin+'/proposta#'+q.token
 const msg=encodeURIComponent('Confira seu orçamento '+q.number+' no MeuCliente. '+url)
 let number=''
 try{number=phone(q.doc.client.whats||q.doc.client.phone)?.slice(1)||''}catch{number=''}
 const dialog=popup('Compartilhar orçamento',`<div class="stack"><p>Quem tiver o link poderá ler e, se pendente, decidir. O link anterior foi revogado. Expira em ${when(q.expires)} ou no vencimento da proposta pendente.</p>
 <label>Link individual<input readonly value="${url}"></label><div class="actions">${btn('copy','Copiar link',true)}
 <a class="button secondary" rel="noopener noreferrer" target="_blank" href="https://wa.me/${number}?text=${msg}">WhatsApp</a>
 <a class="button secondary" href="mailto:${encodeURIComponent(q.doc.client.email||'')}?subject=Orçamento&body=${msg}">Abrir e-mail</a>
 ${q.canMail&&q.doc.client.email?btn('notify','Enviar por e-mail'):''}
 ${navigator.share?btn('native','Compartilhar'):''}${q.state==='pending'?btn('local','Assinar presencialmente'):''}</div></div>`)
 listen(dialog.querySelector('.stack'),async a=>{
  if(a==='notify'&&confirm('Enviar este link para '+q.doc.client.email+'?')){
   const result=await api(ctx,'notify',{id:q.id,token:q.token})
   if(result.accepted){closePopup();toast('Envio aceito pelo provedor.')}
  }
  if(a==='copy'){await navigator.clipboard.writeText(url);toast('Link copiado.')}
  if(a==='native')await navigator.share({title:'Orçamento',url})
  if(a==='local'&&confirm('Para proteger seus dados, sua sessão será encerrada neste navegador. Entregue o aparelho apenas quando o orçamento abrir. Continuar?')){
   await rows(supabase.auth.signOut({scope:'local'}))
   closePopup();location.replace(url)
  }
 })
}
function detail(ctx,q){
 const active=!q.archived
 const controls=(q.state==='draft'&&active?link(url(q.id),'Editar rascunho','button primary'):'')+(active&&['pending','approved'].includes(q.state)?btn('share',q.expires?'Gerar novo link':'Compartilhar / assinar',true):'')+
 (q.expires?btn('revoke','Revogar link'):'')+pdfActions+btn('copy','Duplicar')+
 (q.state!=='draft'?btn('version','Nova versão'):'')+
 (['draft','pending','expired'].includes(q.state)?btn('cancel','Cancelar orçamento'):'')+btn('archive',active?'Arquivar':'Restaurar')
 return wrap(back()+`<div class="actions">${controls}</div>${documentView(q)}<details class="panel"><summary>Histórico de versões</summary>${q.events.map(x=>`<p>v${x.version} · ${actions[x.action]} · ${when(x.time)}</p>`).join('')}</details>`,()=>{
  listen(root(),async a=>{
   if(['pdf','preview'].includes(a))return pdfAction(a,q)
   if(['copy','version'].includes(a)){
    if(a==='version'&&!confirm('Criar uma versão sem assinaturas? A versão pendente será cancelada.'))return
    const id=crypto.randomUUID(),doc=structuredClone(q.doc)
    delete doc.companySign
    await api(ctx,'save',{id,doc,revision:0,customer:q.customer,source:a==='version'?q.id:undefined})
    return ctx.go(url(id))
   }
   if((a!=='share'||q.expires)&&!confirm('Confirmar a ação? Qualquer link anterior deixará de funcionar.'))return
   const updated=await api(ctx,a,{id:q.id,revision:q.revision})
   await ctx.reload()
   if(a==='share')share(ctx,updated)
  })
 })
}
export async function quotes(ctx){
 const f=Object.fromEntries(ctx.query)
 if(ctx.org.owner_id!==ctx.session.user.id)return wrap('<p class="panel">A gestão de orçamentos está disponível para o responsável da empresa.</p>')
 if(!f.id&&!f.new&&!f.resume&&!f.settings)return index(ctx)
 let q=f.id?await api(ctx,'get',{id:f.id}):null
 if(q&&(q.state!=='draft'||q.archived||f.view))return detail(ctx,q)
 const {editor,settings}=await import('./editor.js')
 const prefs=(await api(ctx,'settings')).preferences||{}
 const defaults={...fresh(ctx,prefs),days:10,models:[],templates:[],...prefs}
 if(f.settings)return wrap(back()+'<div id="q-work"></div>',()=>settings(ctx,defaults))
 const secret=await recoveryKey(ctx)
 const cached=await restore(ctx,f.resume||q?.id,secret)
 if(f.resume&&!cached)throw Error('A cópia local expirou. Consulte o histórico.')
 if(cached){
  if(!q&&cached.revision)q=await api(ctx,'get',{id:cached.id})
  if(q&&q.revision!==cached.revision){
   if(confirm('A versão no servidor mudou. Recuperar a edição local como novo rascunho sem assinaturas?')){
    delete cached.doc.companySign
    q={id:crypto.randomUUID(),doc:cached.doc,customer:cached.customer,version:1,revision:0,local:true,state:'draft',recoveredFrom:cached.id}
   }else if(q.state!=='draft'||q.archived)return detail(ctx,q)
  }else q=cached
 }
 if(!q){
  q={id:crypto.randomUUID(),doc:fresh(ctx,prefs),version:1,state:'draft',revision:0,customer:null}
  if(f.customer)assign(q,await client(ctx,f.customer))
 }
 return wrap(back()+'<div id="q-work"></div>',()=>editor(ctx,q,defaults,secret))
}
