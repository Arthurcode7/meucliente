import {plans} from '../config/plans.js'
import {icon} from '../components/ui.js'
import '../styles/plans.css'

const describe={
 individual:'Para quem trabalha por conta própria.',
 professional:'Para atender junto com uma equipe pequena.',
 business:'Para dividir tarefas e delegar aprovações.'
}
export const price=plan=>'R$ '+(plan.cents/100).toFixed(2).replace('.',',')
const count=n=>n.toLocaleString('pt-BR')
export const selectedPlan=()=>{
 try{return plans.find(p=>p.id===sessionStorage.getItem('meucliente.plan'))}
 catch{return null}
}

// Guarde apenas a escolha comercial. O servidor determina preço e acesso.
document.addEventListener('click',event=>{
 const id=event.target.closest?.('#precos [data-plan]')?.dataset.plan
 if(!plans.some(p=>p.id===id))return
 try{sessionStorage.setItem('meucliente.plan',id)}catch{ /* A escolha pode ser refeita nas configurações. */ }
},true)

function benefits(p){
 return [
  p.seats===1?'1 usuário':`Até ${p.seats} usuários`,
  `${count(p.customers)} clientes ativos`,
  'Orçamentos com PDF e assinatura',
  p.seats>1?'Equipe com permissões individuais':'Histórico, tags e campos personalizados',
  p.links?'Funcionários autorizados podem enviar links de aprovação':'Links de aprovação pelo proprietário'
 ]
}
const rows=[
 ['Usuários com o proprietário',p=>p.seats],
 ['Clientes ativos',p=>count(p.customers)],
 ['Orçamentos por mês',()=> 'Sem cota mensal'],
 ['Fotos por orçamento',()=>5],
 ['Atendimentos, tags e campos personalizados',()=> 'Sim'],
 ['PDF, assinatura e exportação CSV',()=> 'Sim'],
 ['Custos e lucro',()=> 'Sim'],
 ['Permissões de equipe',p=>p.seats>1?'Sim':'Não'],
 ['Quem gera links de aprovação',p=>p.links?'Proprietário e equipe autorizada':'Proprietário']
]
export function pricing(){
 return `<section class="price-section" id="precos"><div class="site-wrap">
 <div class="section-heading" data-reveal><span>PLANOS MENSAIS</span><h2>Escolha o plano para o seu negócio</h2>
 <p>O proprietário conta como um usuário. Cada pessoa acessa com seu próprio login.</p></div>
 <div class="plan-cards" data-reveal-group>${plans.map(p=>`<article class="price-card motion-card">
 <h3>${p.name}</h3><p class="price">${price(p)}<small>/mês</small></p>
 <p>${describe[p.id]}</p>
 <ul>${benefits(p).map(item=>`<li>${icon('check',17)}${item}</li>`).join('')}</ul>
 <a class="button primary" data-route data-plan="${p.id}" href="/cadastro?plano=${p.id}">Escolher ${p.name}</a>
 </article>`).join('')}</div>
 <details class="plan-comparison"><summary>Comparar os planos</summary>
 <table><caption class="sr-only">Recursos e limites de cada plano mensal</caption>
 <thead><tr><th scope="col">Recursos</th>${plans.map(p=>`<th scope="col">${p.name}</th>`).join('')}</tr></thead>
 <tbody>${rows.map(([label,value])=>`<tr><th scope="row">${label}</th>${plans.map(p=>`<td data-label="${p.name}">${value(p)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>
 </div></section>`
}

export function subscriptionPanel(subscription,owner,writable){
 const current=plans.find(p=>p.id===subscription?.plan)
 const choice=selectedPlan()
 const paid=subscription?.status==='active'&&writable
 const legacy=subscription?.status==='beta'||(paid&&!subscription.paid_until)
 const until=subscription?.paid_until?new Date(subscription.paid_until).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):''
 const status=legacy?'Acesso anterior preservado':paid?'Assinatura ativa':until?'Período encerrado':'Sem assinatura ativa'
 return `<section class="panel settings-panel plan-settings" id="plans">
 <div class="inline-heading"><h2>Assinatura</h2><span class="pill">${status}</span></div>
 ${writable?`<p><strong>${current?.name||'Contrato anterior'}</strong> · ${count(subscription.customer_limit)} clientes ativos${until?' · Até '+until+' (Brasília)':''}</p>`:'<p>Seus dados continuam disponíveis para consulta. '+(owner?'Escolha um plano e confirme o Pix para habilitar novos registros.':'Fale com o responsável pela empresa para ativar o acesso.')+'</p>'}
 ${!owner?'':`<details class="plan-picker" ${choice||!writable?'open':''}>
 <summary>${paid?'Gerenciar plano':'Escolher plano'}</summary>
 <div class="stack"><p>O Pix paga um mês. A renovação é manual, sem débito automático.${paid?' Para mudar de plano, aguarde o fim do período contratado.':''}</p>
 <div class="plan-options">${plans.map(p=>{
  const active=writable&&current?.id===p.id
  const marked=choice?.id===p.id
  const available=!paid||active&&Boolean(until)
  return `<article class="plan-choice ${marked?'is-selected':active?'is-current':''}">
   <h3>${p.name}</h3>
   ${active?'<span class="pill">Plano atual</span>':marked?'<span class="pill">Selecionado</span>':''}
   <strong>${price(p)}/mês</strong>
   <p>${benefits(p).slice(0,2).join(' · ')}</p>
   <p>${benefits(p).at(-1)}</p>
   ${available?`<button class="button ${marked?'primary':'secondary'}" type="button" data-checkout="${p.id}">${active&&paid?'Renovar':'Contratar'} ${p.name}</button>`:''}
  </article>`
 }).join('')}</div>
 ${legacy?'<p>Antes de trocar, confirme as condições do seu contrato anterior com o suporte.</p>':''}
 <p>Para reduzir a equipe, remova os acessos e convites que excederem as vagas do novo plano. Clientes acima do limite serão preservados.</p></div>
 </details>`}
 </section>`
}
