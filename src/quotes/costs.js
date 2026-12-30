import {blankCosts,estimate} from './pricing.js'
import {brl} from './model.js'
import {input,select} from '../components/ui.js'
import {btn} from './view.js'

export function costsPanel(c=blankCosts(),editable=true){
 const field=(label,key)=>input(label,'costs.'+key,c[key],{inputmode:'decimal',placeholder:'0,00',max:13})
 return `<details class="q-costs"><summary>Custos e lucro</summary><div class="stack">
 <small>Uso interno · Estes dados ficam fora do documento do cliente.</small>
 <div class="form-grid">${field('Materiais (R$)','materials')}${field('Mão de obra (R$)','labor')}${field('Outros custos (R$)','other')}
 ${select('Método','costs.mode',[['margin','Margem sobre a venda'],['markup','Acréscimo sobre o custo']],c.mode)}
 ${field('Percentual desejado (%)','rate')}</div>
 <small>A margem usa o preço de venda como base. O acréscimo usa o custo total.</small>
 <div id="q-estimate" aria-live="polite"></div>
 ${editable?`<small>Aplicar redistribui os preços unitários proporcionalmente e mantém o desconto.</small>
 <div class="actions">${btn('suggest','Aplicar valor sugerido')}</div>
 <details><summary>Definir outro total</summary>
 ${input('Valor final cobrado (R$)','target','',{inputmode:'decimal',max:14})}${btn('target','Aplicar total')}</details>`:''}
 </div></details>`
}
export function showEstimate(el,c,charged){
 const button=el('[data-do=suggest]'),out=el('#q-estimate')
 if(!out)return
 if(button)button.disabled=true
 try{
  const r=estimate(c||blankCosts(),charged)
  if(button)button.disabled=!r.suggested
  const rows=[['Custo total',r.cost],['Valor sugerido',r.suggested],[r.profit<0?'Prejuízo estimado':'Lucro estimado',r.profit],['Margem real',r.actual],['Valor final cobrado',charged]]
  out.innerHTML='<dl class="q-totals">'+rows.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+(v==null?'—':typeof v==='string'?v:brl(v))+'</dd></div>').join('')+'</dl>'
 }catch(error){out.textContent=error.message}
}
