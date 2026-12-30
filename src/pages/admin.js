import {area,button,closePopup,empty,formError,heading,input,link,popup,select,skeleton,toast} from '../components/ui.js'
import {segments,money,escape as e} from '../utils/data.js'
import {rpc} from '../services/supabase.js'
import {plans} from '../config/plans.js'
import './admin.css'

const base='/app/admin'
const sections={dashboard:'Visão geral',companies:'Oficinas',payments:'Pagamentos',alerts:'Alertas',audit:'Auditoria'}
const paths={dashboard:'',companies:'/oficinas',payments:'/pagamentos',alerts:'/alertas',audit:'/auditoria'}
const states={test:'Em teste',paid:'Pago',manual:'Liberado manualmente',pending:'Pendente',grace:'Em tolerância',blocked:'Bloqueada',cancelled:'Cancelada',scheduled:'Exclusão agendada',deleted:'Excluída logicamente'}
const paymentStates={paid:'Pago',pending:'Pendente',expired:'Expirado',cancelled:'Recusado ou cancelado',refunded:'Estornado'}
const labels={note:'Salvar observação',extend:'Liberar dias sem cobrança',release:'Liberar acesso por um mês',block:'Bloquear oficina',unblock:'Desbloquear oficina',plan:'Mudar plano',cancel:'Cancelar assinatura',schedule:'Agendar exclusão',unschedule:'Cancelar exclusão agendada',delete:'Confirmar exclusão lógica',restore:'Restaurar oficina'}
const planOptions=plans.map(p=>[p.id,p.name])
const plan=id=>plans.find(p=>p.id===id)?.name??(id==='basic'?'Individual (anterior)':'—')
const brl=c=>c==null?'—':money(c/100)
const day=(date,time=false)=>date?new Date(date.length===10?date+'T12:00:00Z':date).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',...(time?{timeStyle:'short'}:{})}):'—'
const read=(section,filters={})=>rpc('admin_read',{section,filters})
const companyLink=(id,name)=>id?link(base+'/oficinas/'+encodeURIComponent(id),e(name),'text-link'):'Todas as oficinas'
const tag=(status,dict=states)=>`<span class="pill" data-admin-state="${e(status)}">${e(dict[status]||'Indisponível')}</span>`
const panel=(title,body)=>`<section class="panel settings-panel"><h2>${title}</h2>${body}</section>`
const facts=entries=>`<dl class="ma-facts">${entries.map(([k,v])=>`<div><dt>${e(k)}</dt><dd>${e(v??'—')}</dd></div>`).join('')}</dl>`
const compact=(title,subtitle)=>`<div>${title}<small>${e(subtitle)}</small></div>`
const cmd=(action,danger=false)=>button(labels[action],'button '+(danger?'danger-outline':'secondary'),'',
 `type="button" data-action="${action}"`)
const none=()=>empty('Nenhum registro encontrado')

function table(cols,rows){
 if(!rows.length)return none()
 return `<table class="ma-table"><thead><tr>${cols.map(c=>`<th scope="col">${e(c)}</th>`).join('')}</tr></thead>
 <tbody>${rows.map(row=>`<tr>${row.map((cell,i)=>`<td><span aria-hidden="true">${e(cols[i])}</span><div>${cell}</div></td>`).join('')}</tr>`).join('')}</tbody></table>`
}
const kpis=entries=>`<div class="ma-metrics">${entries.map(([name,value])=>`<div class="panel"><span>${e(name)}</span><strong>${e(value)}</strong></div>`).join('')}</div>`
function alerts(rows){
 return rows.length?`<ul class="ma-list">${rows.map(a=>`<li>${compact(companyLink(a.org,a.name),a.label)}<time>${day(a.date)}</time></li>`).join('')}</ul>`:empty('Sem alertas no momento')
}
function graph(rows,key,title){
 const max=Math.max(1,...rows.map(m=>Number(m[key])))
 return panel(title,`<ol class="ma-chart">${rows.map(m=>`<li><span>${e(m.month.split('-').reverse().join('/'))}</span>
 <meter min="0" max="${max}" value="${Number(m[key])}" aria-label="${title} em ${e(m.month)}"></meter>
 <b>${key==='revenue'?brl(m[key]):e(m[key])}</b></li>`).join('')}</ol>`)
}
function dashboard(d){
 return kpis([['Oficinas',d.total],['Pagando',d.paid],['Em teste',d.test],['Acesso manual',d.manual],
 ['Pendentes',d.pending],['Em tolerância',d.grace],['Bloqueadas',d.blocked],['Na fila de exclusão',d.scheduled],['Canceladas',d.cancelled]])+
 panel('Receita confirmada',facts([['Neste mês',brl(d.revenue)],['Mês anterior',brl(d.previous)],['Receita mensal estimada',brl(d.mrr)]])+
 '<small>Estimativa mensal pelos planos pagos ativos. Liberações manuais não geram receita.</small>')+
 panel('Precisa da minha atenção',alerts(d.alerts||[])+link(base+'/alertas','Ver todos os alertas','text-link'))+
 panel('Base de oficinas',facts([...plans.map(p=>[p.name+' · '+brl(p.cents),d[p.id]]),['Novas em 7 dias',d.new7],['Novas em 30 dias',d.new30],['Vencem em 7 dias',d.soon]]))+
 `<div class="ma-pair">${graph(d.months||[],'signups','Cadastros mensais')}${graph(d.months||[],'revenue','Receita por mês')}</div>`
}
const use=(n,limit)=>limit==null?`${n} · sem cota mensal`:`${n} de ${limit}`
function fields(c){
 return [['Oficina',c.name],['Responsável',c.owner],['Segmento',c.segment],['Cidade',c.city],['Bairro',c.district],['UF',c.uf],
 ['Telefone',c.phone],['E-mail',c.email],['Plano',plan(c.plan)],['Mensalidade',brl(c.cents)],['Situação',states[c.status]],
 ['Cadastro',day(c.created_at)],['Último pagamento',day(c.last_paid)],['Valor pago',brl(c.last_cents)],['Vencimento',day(c.due)],
 ['Último acesso',day(c.last_login,true)],['Vagas usadas, incluindo convites',use(c.users,c.seats)],['Clientes ativos',use(c.customers,c.customer_limit)],
 ['Orçamentos no mês',use(c.quotes,c.quote_limit)],['Links no mês',use(c.links,c.link_limit)],
 ['Bloqueio',day(c.blocked_at)],['Exclusão agendada',day(c.delete_at)]]
}
function companies(rows){
 return table(['Oficina','Plano','Situação','Vencimento','Uso e contato'],rows.map(c=>[
  compact(companyLink(c.id,c.name),[c.owner,c.segment,c.city,c.uf].filter(Boolean).join(' · ')),
  compact(e(plan(c.plan)),brl(c.cents)),tag(c.status),day(c.due),
  `<details><summary>Ver resumo</summary>${facts(fields(c))}</details>`
 ]))
}
const provider={approved:'Aprovado',pending:'Pendente',rejected:'Recusado',cancelled:'Cancelado',expired:'Expirado',refunded:'Estornado',charged_back:'Contestado',creating:'Em criação',in_process:'Em análise',authorized:'Autorizado',in_mediation:'Em mediação'}
function payments(rows){
 return table(['Oficina','Plano e valor','Situação','Datas','Transação Pix'],rows.map(p=>[
  compact(companyLink(p.org,p.name),p.owner),compact(brl(p.cents),plan(p.plan)),
  compact(tag(p.status,paymentStates),provider[p.provider_status]||''),
  compact('Criado em '+day(p.created_at,true),'Pago em '+day(p.paid_at,true)+' · Cobertura até '+day(p.coverage_end)),
  compact(e(p.provider_id||'—'),'Pix válido até '+day(p.expires_at,true))
 ]))
}
function snapshot(s){
 if(!s)return '—'
 if(s.count!=null)return e(s.count)+' oficinas exportadas'
 return facts([['Plano',plan(s.plan)],['Situação',states[s.status]],['Vencimento',day(s.due,true)],['Bloqueio',day(s.blocked_at,true)],['Exclusão',day(s.delete_at,true)],['Observação',s.note]].filter(([,v])=>v&&v!=='—'))
}
function events(rows){
 const all={...labels,export:'Exportação de oficinas',grace:'Início da tolerância',blocked:'Bloqueio por atraso',scheduled:'Exclusão agendada',pix_approved:'Pix confirmado',pix_reversed:'Pix revertido'}
 return table(['Quando','Oficina','Responsável','Alteração'],rows.map(a=>[
  day(a.happened,true),companyLink(a.org,a.name),e(a.actor||'Sistema'),
  `<details><summary>${e(all[a.action]||'Mudança automática')}</summary><p>${e(a.reason)}</p>
  <strong>Antes</strong>${snapshot(a.before_state)}<strong>Depois</strong>${snapshot(a.after_state)}</details>`
 ]))
}
function detail(d,own){
 const c=d.company
 const digits=c.phone?.replace(/\D/g,'')
 const contacts=`<div class="actions">
 ${digits?`<a class="button secondary" href="https://wa.me/${digits}" rel="noopener noreferrer" target="_blank">WhatsApp</a>`:''}
 ${c.email?`<a class="button secondary" href="mailto:${encodeURIComponent(c.email)}">Enviar e-mail</a>`:''}</div>`
 const actions=c.status==='deleted'?cmd('restore'):cmd('extend')+cmd('release')+(c.status==='test'?'':cmd('plan'))+
  (c.status==='blocked'?cmd('unblock'):own||c.status==='scheduled'?'':cmd('block',true))+
  (own||c.status==='cancelled'?'':cmd('cancel',true))+
  (c.status==='scheduled'?cmd('unschedule')+(!own&&Date.parse(c.delete_at)<=Date.now()?cmd('delete',true):''):own?'':cmd('schedule',true))
 return panel('Ficha da oficina',tag(c.status)+facts(fields(c))+contacts)+
 panel('Gerenciar assinatura',(c.status==='test'?'<p>Para mudar o plano desta conta de teste, escolha o plano ao liberar o acesso por um mês.</p>':'')+`<div class="actions">${actions}</div>`)+
 panel('Observação interna',`<p class="prewrap">${e(d.note||'Nenhuma observação registrada.')}</p>${button('Editar observação','button secondary','','data-action="note"')}`)+
 panel('Uso acumulado',facts([['Clientes cadastrados',d.customers_total],['Orçamentos criados',d.quotes_total],['Links gerados',d.links_total],['Última atividade',day(d.last_activity,true)]]))+
 panel('Equipe',table(['Pessoa','Permissões'],(d.members||[]).map(m=>[compact(e(m.name),m.email),m.role==='owner'?'Proprietário':['Consulta',m.crm&&'Clientes e atendimentos',m.quotes&&'Orçamentos',m.links&&'Links'].filter(Boolean).join(' · ')])))+
 panel('Histórico de pagamentos',payments(d.payments||[]))+panel('Histórico de alterações',events(d.events||[]))
}
function confirm(ctx,d,action){
 const c=d.company
 const days=['extend','schedule'].includes(action)
 const change=['plan','release'].includes(action)
 const explanation={release:'Libera acesso manual sem confirmar recebimento nem alterar o Pix. Remove bloqueios e agendamentos de exclusão.',extend:'Os dias são somados ao prazo restante ou começam agora, sem registrar pagamento. A liberação remove bloqueios e agendamentos de exclusão. Após o vencimento, há 3 dias de tolerância.',delete:'A oficina ficará inativa. Os dados serão preservados.',cancel:'O acesso será cancelado e os dados serão mantidos.',schedule:'Bloqueia o acesso agora. A exclusão lógica ainda exigirá confirmação.',plan:'A mudança não registra recebimento.',unblock:'Se o prazo já acabou, use Liberar dias sem cobrança para conceder novos dias.'}
 const form=`<form class="stack" autocomplete="off"><p><strong>${e(c.name)}</strong> · ${e(plan(c.plan))} · ${e(states[c.status])}</p>
 ${explanation[action]?'<p>'+explanation[action]+'</p>':''}
 ${change?select('Plano','plan',planOptions,c.plan==='basic'?'individual':c.plan,true):''}
 ${action==='extend'?`<div class="actions">${[1,3,7,30].map(n=>`<button class="button secondary" type="button" data-days="${n}">${n} ${n===1?'dia':'dias'}</button>`).join('')}</div>`:''}
 ${days?'<label>Quantidade de dias<input name="days" inputmode="numeric" type="number" min="1" max="3650" required></label>':''}
 ${action==='note'?area('Observação privada','note',d.note||'',2000):input('Motivo','reason','',{required:true,max:400})}
 ${action==='delete'?input('Digite EXCLUIR para confirmar','confirmation','',{required:true}):''}
 ${formError}${button('Confirmar','button '+(['block','delete','cancel','schedule'].includes(action)?'danger':'primary'),'','type="submit"')}</form>`
 const dialog=popup(labels[action],form,async data=>{
  if(action==='delete'&&data.get('confirmation')!=='EXCLUIR')throw Error('Digite EXCLUIR para confirmar.')
  data.delete('confirmation')
  const payload=Object.fromEntries(data)
  if(action==='delete')payload.confirm='EXCLUIR'
  if(days)payload.days=Number(payload.days)
  if(action!=='note'&&!payload.reason.trim())throw Error('Informe um motivo.')
  const result=await rpc('admin_action',{org:c.id,action,payload})
  closePopup()
  toast(action==='extend'?'Novo vencimento em '+day(result.due,true):'Alteração registrada.')
  await ctx.reload()
 })
 if(action==='extend'){
  const field=dialog.querySelector('[name=days]')
  const preview=document.createElement('output')
  preview.setAttribute('aria-live','polite')
  field.parentElement.after(preview)
  const refresh=()=>{
   const start=Math.max(Date.now(),Date.parse(c.due)||0)
   preview.textContent=field.validity.valid?'Vencimento previsto em '+day(new Date(start+field.valueAsNumber*86400000).toISOString(),true):''
  }
  field.oninput=refresh
  for(const option of dialog.querySelectorAll('[data-days]')){
   option.onclick=()=>{
    field.value=option.dataset.days
    refresh()
   }
  }
 }
}
function filters(section){
 const org=section==='companies'
 return `<form id="admin-filters" class="panel ma-filter" autocomplete="off">
 ${input('Busca','q','',{placeholder:org?'Oficina, dono, e-mail ou telefone':'Oficina, dono ou transação'})}
 ${select('Plano','plan',[['','Todos'],...planOptions])}
 ${select('Situação','status',[['','Todas'],...Object.entries(org?states:paymentStates)])}
 ${org?select('Segmento','segment',[['','Todos'],...segments.map(v=>[v,v])])+input('Cidade','city')+
 '<label class="check"><input type="checkbox" name="soon">Vencem em 7 dias</label>':
 input('De','from','',{type:'date'})+input('Até','to','',{type:'date'})}
 <div class="actions">${button('Filtrar','button primary','','type="submit"')}${button('Limpar','button secondary','','type="reset"')}</div></form>`
}
const csvCell=v=>{
 const raw=String(v??'')
 return '"'+(/^[\s\u0000-\u001f]*[=+@-]/.test(raw)?"'":'')+raw.replaceAll('"','""')+'"'
}
async function download(filter,control){
 const lines=[]
 let offset=0
 do{
  const {rows,total}=await read('export',{...filter,offset})
  if(!control.isConnected)return
  if(!rows.length)break
  if(!offset)lines.push(fields(rows[0]).map(([k])=>csvCell(k)).join(';'))
  for(const row of rows)lines.push(fields(row).map(([,v])=>csvCell(v)).join(';'))
  offset+=rows.length
  if(offset>=total)break
 }while(true)
 if(!lines.length)return toast('Nenhuma oficina para exportar.')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}))
 a.download='Oficinas-MeuCliente.csv'
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
const lists={companies,payments,audit:events,alerts}
function renderList(section,data,offset){
 const page=offset/25+1
 return (section==='payments'?panel('Recebido no período',`<strong>${brl(data.received)}</strong>`):'')+
 lists[section](data.rows||[])+`<div class="pagination"><span>${e(data.total)} registros · Página ${page}</span><div class="actions">
 ${offset?button('Anterior','button secondary','','data-offset="'+(offset-25)+'"'):''}
 ${offset+25<data.total?button('Próxima','button secondary','','data-offset="'+(offset+25)+'"'):''}</div></div>`
}
function bindList(root,section){
 const form=root.querySelector('form')
 const target=root.querySelector('#ma-list')
 const csv=root.querySelector('[data-csv]')
 let filter={},sequence=0
 async function load(offset){
  const ticket=++sequence
  target.innerHTML=skeleton()
  if(csv)csv.disabled=true
  try{
   const data=await read(section,{...filter,offset})
   if(ticket!==sequence||!root.isConnected)return
   target.innerHTML=renderList(section,data,offset)
   if(csv)csv.disabled=false
   target.focus()
  }catch(err){if(ticket===sequence)target.innerHTML=`<p role="alert">${e(err.message)}</p>`}
 }
 if(form){
  form.onsubmit=ev=>{
   ev.preventDefault()
   const f=Object.fromEntries([...new FormData(form)].filter(([,v])=>v.trim()))
   if(f.from&&f.to&&f.from>f.to)return toast('Confira as datas do período.')
   if(f.soon)f.soon=true
   filter=f
   load(0)
  }
  form.onreset=()=>{filter={};load(0)}
 }
 if(csv)csv.onclick=async()=>{
  if(!window.confirm('Baixar os dados das oficinas filtradas, incluindo telefone e e-mail? Guarde o arquivo em local seguro.'))return
  csv.disabled=true
  try{await download(filter,csv)}catch(err){toast(err.message)}finally{csv.disabled=false}
 }
 target.onclick=ev=>{
  const control=ev.target.closest('[data-offset]')
  if(control)load(Number(control.dataset.offset))
 }
}
export async function admin(ctx,path){
 const org=path.match(/^\/app\/admin\/oficinas\/([a-f0-9-]{36})$/i)?.[1]
 const section=org?'detail':Object.keys(paths).find(k=>base+paths[k]===path)
 if(!section)throw Error('Página indisponível.')
 const active=org?'companies':section
 const data=await read(section,org?{org}:{})
 if(!data||(org&&!data.company))throw Error('Registro indisponível.')
 const headingText=org?e(data.company.name):sections[section]
 const nav=Object.entries(paths).map(([key,url])=>`<a href="${base+url}" data-route ${active===key?'aria-current="page"':''}>${sections[key]}</a>`).join('')
 const actions=section==='companies'?button('Exportar CSV','button secondary','','type="button" data-csv'):org?link(base+'/oficinas','Voltar à lista','button secondary'):''
 const html=`<div id="mc-admin" class="stack"><nav aria-label="Administração do MeuCliente">${nav}</nav>
 ${heading(headingText,'Administração do MeuCliente',actions)}
 ${['companies','payments'].includes(section)?filters(section):''}
 ${org?detail(data,ctx.org?.id===org&&ctx.org?.owner_id===ctx.session.user.id):section==='dashboard'?dashboard(data):`<div class="stack" id="ma-list" tabindex="-1">${renderList(section,data,0)}</div>`}</div>`
 return {html,bind(){
  const root=document.querySelector('#mc-admin')
  if(org)root.onclick=ev=>{
   const control=ev.target.closest('[data-action]')
   if(control)confirm(ctx,data,control.dataset.action)
  }
  else if(section!=='dashboard')bindList(root,section)
 }}
}
