import { icon,link,heading,empty } from '../components/ui.js'
import { escape as e,formatDate,initials,localDate } from '../utils/data.js'
import { rows,result,scoped,table,rpc } from '../services/supabase.js'
export function avatar(name) { return `<span class="avatar" aria-hidden="true">${e(initials(name))}</span>` }
export const customerRef=customer=>link('/app/clientes/'+customer.id,avatar(customer.name)+'<span>'+e(customer.name)+'</span>','customer-ref')
export async function dashboard(ctx) {
 const org=ctx.org.id
 const now=new Date()
 const startMonth=new Date(now.getFullYear(),now.getMonth(),1)
 const nextMonth=new Date(now.getFullYear(),now.getMonth()+1,1)
 const monthStart=localDate(startMonth)
 const end=localDate(nextMonth)
 const customers=()=>table('customers').select('id',{count:'exact',head:true}).eq('organization_id',org)
 const [total,newCount,interactionCount,recent,activities,served]=await Promise.all([
  result(customers()),
  result(customers().gte('created_at',startMonth.toISOString()).lt('created_at',nextMonth.toISOString())),
  result(table('interactions').select('id',{count:'exact',head:true}).eq('organization_id',org).gte('occurred_on',monthStart).lt('occurred_on',end)),
  rows(scoped('customers',org,'id,name,created_at').order('created_at',{ascending:false}).limit(6)),
  rows(scoped('interactions',org,'id,title,created_at,customers(id,name)').order('created_at',{ascending:false}).order('id').limit(6)),
  rpc('count_recently_served',{p_org:org})
 ])
 const timeline=[
  ...recent.map(customer=>({title:'Cliente cadastrado',name:customer.name,at:customer.created_at})),
  ...activities.map(activity=>({title:activity.title,name:activity.customers?.name,at:activity.created_at}))
 ].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,6)
 const metrics=[['users-round','Clientes cadastrados',total.count],['user-round-plus','Novos neste mês',newCount.count],['calendar-check','Atendimentos neste mês',interactionCount.count],['history','Clientes atendidos em 30 dias',served]]
 return heading('Olá, '+e(ctx.profile?.name?.split(/\s+/)[0] ?? ctx.org.name)+'!','Acompanhe os clientes e atendimentos da sua empresa.',link('/app/clientes/novo','Novo cliente','button primary','plus')+link('/app/atendimentos?novo=1','Registrar atendimento','button secondary','calendar-plus'))+
 `<div class="metrics">${metrics.map(([symbol,label,value])=>`<article class="panel metric"><span class="feature-icon">${icon(symbol)}</span><p>${label}</p><strong>${value}</strong></article>`).join('')}</div>
 <div class="dashboard-grid"><section class="panel"><div class="panel-heading"><h2>Clientes recentes</h2>${link('/app/clientes','Ver clientes','text-link')}</div>
 ${recent.length?`<ul class="record-list">${recent.map(customer=>`<li>${customerRef(customer)}<time>${formatDate(customer.created_at)}</time></li>`).join('')}</ul>`:empty('Nenhum cliente cadastrado','Os próximos cadastros aparecerão aqui.','users-round')}</section>
 <section class="panel"><div class="panel-heading"><h2>Atividades recentes</h2>${link('/app/atendimentos','Ver atendimentos','text-link')}</div>
 ${timeline.length?`<ul class="record-list">${timeline.map(activity=>`<li><div><strong>${e(activity.title)}</strong><small>${e(activity.name)}</small></div><time>${formatDate(activity.at)}</time></li>`).join('')}</ul>`:empty('Nenhuma atividade registrada','Novos cadastros e atendimentos aparecerão aqui.','history')}</section></div>`
}
