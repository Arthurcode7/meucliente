import {localDate} from '../utils/data.js'
export const states={draft:'Rascunho',pending:'Pendente de aprovação',approved:'Aprovado',refused:'Recusado',expired:'Vencido',cancelled:'Cancelado'}
export const categories=['Serviço','Mão de obra','Material','Peça','Produto','Outros']
export const units=['Unidade','Hora','Dia','Metro','m²','Litro','Quilograma','Sessão','Serviço completo']
export const payments=['PIX','Dinheiro','Cartão de crédito','Cartão de débito','Transferência bancária','Pagamento parcelado','Entrada mais saldo restante','Outra']
export const photoLimit=5
export const models={
 'Serviços gerais':[],Automotivo:['Veículo','Placa'],'Beleza e estética':['Procedimento'],
 'Construção e reformas':['Local de execução'],'Assistência técnica':['Equipamento'],Outros:[]
}
export const clauses=`Validade
Os valores apresentados neste orçamento são válidos até a data de validade indicada no documento.

Autorização
A aprovação deste orçamento representa a autorização para execução dos serviços expressamente descritos, conforme os valores e condições apresentados.

Serviços adicionais
Qualquer serviço adicional não previsto neste orçamento deverá ser informado ao cliente e dependerá de sua autorização prévia.

Pagamento
O pagamento deverá respeitar as condições comerciais estabelecidas neste documento.

Direitos do consumidor
Permanecem assegurados os direitos e garantias previstos na legislação aplicável.`
export const consent='Li e concordo com os serviços, valores e condições apresentados neste orçamento.'
export const party={name:'Nome',phone:'Telefone',whats:'WhatsApp',email:'E-mail',tax:'CPF ou CNPJ (opcional)',address:'Endereço'}
export const business={...party,name:'Nome comercial',legal:'Razão social',owner:'Responsável',header:'Cabeçalho',footer:'Rodapé'}
export const customer={...party,name:'Nome completo',notes:'Observações para o documento'}
export const info={title:'Título',issued:'Emissão',valid:'Validade',start:'Início previsto',end:'Conclusão prevista',category:'Categoria',professional:'Profissional responsável',description:'Descrição geral',notes:'Observações'}
export const item=()=>({name:'',description:'',category:categories[0],unit:units[0],qty:'1',price:'',discount:'',kind:'R$'})
export const fields=labels=>labels.map(label=>({label,value:''}))
export function fresh(ctx){
 const date=new Date()
 date.setDate(date.getDate()+7)
 const model=({'Oficina mecânica':'Automotivo','Salão de beleza':'Beleza e estética',Barbearia:'Beleza e estética','Assistência técnica':'Assistência técnica'})[ctx.org.segment]||'Serviços gerais'
 return {simple:true,company:{name:ctx.org.name||ctx.profile?.name||''},client:{},issued:localDate(),valid:localDate(date),title:'',model,
  details:fields(models[model]),items:[item()],photos:[],terms:clauses,conditions:'',notes:'',count:'1',kind:'R$',discount:'',fee:'',deposit:''}
}
export function payment(d){return [d.method,d.due,d.conditions].filter(Boolean).join(' · ')}
export function startCopy(doc){
 const copy=structuredClone(doc)
 delete copy.companySign
 delete copy.logo
 delete copy.logoHash
 delete copy.company.header
 delete copy.company.footer
 const date=new Date()
 copy.issued=localDate(date)
 date.setDate(date.getDate()+7)
 copy.valid=localDate(date)
 return copy
}
export function decimal(s,places=2){
 const parts=String(s||'0').replace(',','.').split('.')
 if(parts.length>2||!/^\d{1,11}$/.test(parts[0])||!/^[0-9]*$/.test(parts[1]||'')||(parts[1]||'').length>places) throw Error('Confira os valores e as casas decimais.')
 return BigInt(parts[0]+(parts[1]||'').padEnd(places,'0'))
}
const bounded=x=>{if(x<0n||x>9000000000000n)throw Error('Valor fora do limite.');return Number(x)}
function rebate(amount,s,mode){
 const n=decimal(s)
 if(mode==='%'&&n>10000n||mode!=='%'&&n>amount)throw Error('Desconto acima do valor.')
 return mode==='%'?(amount*n+5000n)/10000n:n
}
export function calculate(d){
 const groups={Serviços:0,Materiais:0,Produtos:0,Outros:0}
 let gross=0n,discount=0n
 const lines=d.items.map(i=>{
  const qty=decimal(i.qty,3)
  if(!qty)throw Error('A quantidade precisa ser positiva.')
  const value=(qty*decimal(i.price)+500n)/1000n
  const cut=rebate(value,i.discount,i.kind)
  gross+=value;discount+=cut
  groups[['Serviços','Serviços','Materiais','Materiais','Produtos','Outros'][categories.indexOf(i.category)]]+=bounded(value)
  return {total:bounded(value-cut),cut:bounded(cut)}
 })
 discount+=rebate(gross-discount,d.discount,d.kind)
 const fee=decimal(d.fee),deposit=decimal(d.deposit),total=gross-discount+fee,balance=total-deposit,n=Number(d.count)
 if(balance<0n)throw Error('Entrada acima do total.')
 if(!Number.isInteger(n)||n<1||n>120)throw Error('Informe de 1 a 120 parcelas.')
 const installments=Array.from({length:n},(_,i)=>bounded(balance/BigInt(n)+(BigInt(i)<balance%BigInt(n)?1n:0n)))
 return {lines,groups,gross:bounded(gross),discount:bounded(discount),fee:bounded(fee),deposit:bounded(deposit),total:bounded(total),balance:bounded(balance),installments}
}
const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'})
export const brl=n=>currency.format(Number(n)/100)
export function totals(m,simple=false){
 if(simple)return [['Subtotal',brl(m.gross)],...(m.discount?[['Desconto',brl(-m.discount)]]:[]),['Total',brl(m.total)]]
 const pieces=m.installments
 return [...Object.entries(m.groups).filter(([,n])=>n),['Subtotal',m.gross],['Descontos',-m.discount||0],['Acréscimos',m.fee],['Total',m.total],['Entrada',m.deposit],['Saldo',m.balance]].map(([k,n])=>[k,brl(n)]).concat([...new Set(pieces)].map(x=>['Parcelas',pieces.filter(n=>n===x).length+' × '+brl(x)]))
}
