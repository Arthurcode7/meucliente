import './quotes.css'
import {escape as e,formatDate} from '../utils/data.js'
import {button,toast,input,area,skeleton} from '../components/ui.js'
import {states,business,customer,info,totals,brl,decimal} from './model.js'
import {pad,padHTML,validInk,inkImage} from './ink.js'

export const btn=(a,label,primary=false,symbol='')=>button(label,'button '+(primary?'primary':'secondary'),symbol,'type="button" data-do="'+a+'"')
export const jpg=s=>'data:image/jpeg;base64,'+s
export const when=time=>new Date(time).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' (Brasília)'
export const pairs=(labels,o)=>Object.entries(labels).filter(([k])=>o[k]).map(([k,v])=>[v,['issued','valid','start','end'].includes(k)?formatDate(o[k]):o[k]])
export function sections(d){
 return [['Empresa',pairs(business,d.company)],['Cliente',pairs(customer,d.client)],['Proposta',pairs(info,d)],
 [d.model,d.details.filter(x=>x.value).map(x=>[x.label,x.value])]]
}
export const summary=m=>`<dl class="q-totals">${totals(m).map(([k,v])=>`<div class="${k==='Total'?'q-total':''}"><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`
export const lineInfo=(x,m)=>x.qty+' × '+x.unit+' · '+brl(decimal(x.price))+' · '+x.category+' · Desconto '+brl(m.cut)
export async function request(a,data={},ctx){
 const headers={'Content-Type':'application/json'}
 if(ctx){
  const {supabase}=await import('../services/supabase.js')
  const {data:{session}}=await supabase.auth.getSession()
  if(!session||session.user.id!==ctx.session.user.id)throw Error('Entre novamente.')
  headers.Authorization='Bearer '+session.access_token
 }
 const r=await fetch('/api/quotes',{method:'POST',headers,body:JSON.stringify({...data,a,org:ctx?.org.id})})
 const result=await r.json().catch(()=>({error:'Resposta indisponível. Confira a conexão.'}))
 if(!r.ok||result.error)throw Object.assign(Error(result.error),{status:r.status})
 return result
}
export function listen(root,handler){
 root.onclick=async ev=>{
  const b=ev.target.closest('button[data-do]')
  if(!b||b.disabled)return
  b.disabled=true
  try{await handler(b.dataset.do,b)}catch(err){toast(err.message)}finally{b.disabled=false}
 }
}
export const pdfActions=btn('pdf','Baixar PDF',false,'download')+btn('preview','Visualizar / imprimir')
export async function pdfAction(a,q){
 const tab=a==='preview'&&window.open('about:blank','_blank')
 try{
  const {generate}=await import('./pdf.js')
  const url=URL.createObjectURL(new Blob([await generate(q)],{type:'application/pdf'}))
  if(tab){tab.opener=null;tab.location.replace(url)}
  else{
   const link=document.createElement('a')
   link.href=url;link.download='Orcamento-'+(q.number||'Previa')+'-v'+q.version+'-'+(q.doc.client.name||'Cliente').replace(/[^\p{L}\d]+/gu,'-').slice(0,60)+'.pdf'
   link.click()
  }
  setTimeout(()=>URL.revokeObjectURL(url),300000)
 }catch{if(tab)tab.close();throw Error('Não foi possível gerar o PDF. Confira os dados e tente novamente.')}
}
export function documentView(q){
 const d=q.doc,m=d.money,r=q.decision
 return `<article class="panel stack q-paper">
 <div class="actions">${d.logo?`<img class="q-logo" alt="Logo da empresa" src="${jpg(d.logo)}">`:''}<strong>${e(q.number||'Prévia')} · v${q.version}</strong><span class="pill" data-status="${q.state==='approved'?'done':q.state}">${states[q.state]}</span></div>
 <h2>${e(d.title||'Orçamento')}</h2>
 ${sections(d).map(([title,rows])=>rows.length?`<section><h3>${e(title)}</h3>${rows.map(([k,v])=>`<p><b>${e(k)}</b> · ${e(v)}</p>`).join('')}</section>`:'').join('')}
 <section><h3>Composição</h3>${d.items.map((x,i)=>`<div class="q-line"><strong>${i+1}. ${e(x.name)} · ${brl(m.lines[i].total)}</strong><p>${e(x.description)}</p><small>${e(lineInfo(x,m.lines[i]))}</small></div>`).join('')}</section>
 ${summary(m)}
 <section><h3>${e(d.method)}</h3><p>${e(d.due)}</p><p>${e(d.conditions)}</p></section>
 ${d.photos.filter(x=>x.show).map(x=>`<figure><img src="${jpg(x.data)}" alt="${e(x.caption||'Anexo')}"><figcaption>${e(x.caption)}</figcaption></figure>`).join('')}
 <section><h3>Termos comerciais</h3><p>${e(d.terms)}</p></section>
 ${d.companySign?`<section><h3>Responsável · ${e(d.company.owner)}</h3><img alt="Assinatura da empresa" src="${inkImage(d.companySign)}"></section>`:''}
 ${r?`<section><h3>${states[q.state]} · ${when(r.time)}</h3>${r.consent?`<p>${e(d.agreement)}</p><img alt="Assinatura do cliente" src="${inkImage(r.strokes)}"><strong>${e(r.name)}</strong><p>Registro ${r.id}</p>`:`<p>${e(r.reason)}</p>`}</section>`:''}
 ${q.fingerprint?`<small>SHA-256 · ${e(q.fingerprint)}</small>`:''}</article>`
}
export async function proposal(root){
 document.title='Orçamento · MeuCliente'
 const token=location.hash.slice(1)
 root.innerHTML='<main id="principal" class="q-public stack">'+skeleton()+'</main>'
 const main=root.querySelector('main')
 function show(q){
  main.innerHTML=`<h1>Orçamento</h1>${documentView(q)}<div class="actions">${pdfActions}</div>
  ${q.state==='pending'?`<section class="panel stack"><h2>Assinatura eletrônica</h2>
  <p>Seu nome, assinatura e horário serão registrados pela empresa para comprovar a decisão. Guarde sua cópia e não encaminhe este link.</p>
  ${input('Nome completo do assinante','signer','',{autocomplete:'name'})}
  <label class="check"><input type="checkbox" name="consent">${e(q.doc.agreement)}</label>
  ${padHTML}<div>${btn('approve','Confirmar assinatura',true)}</div>
  <details><summary>Recusar orçamento</summary>${area('Motivo opcional','reason','',500)}${btn('refuse','Confirmar recusa')}</details></section>`:''}`
  let lines=[],busy=false
  if(q.state==='pending')pad(main,v=>{lines=v;if(v.length)document.querySelector('#toast').classList.remove('shown')})
  listen(main,async a=>{
   if(['pdf','preview'].includes(a))return pdfAction(a,q)
   if(busy)return
   const name=main.querySelector('[name=signer]').value.trim(),consent=main.querySelector('[name=consent]').checked
   if(a==='approve'&&(!consent||name.length<3||!validInk(lines)))throw Error('Informe seu nome, aceite os termos e assine na área indicada.')
   if(a==='refuse'&&!confirm('Confirma a recusa deste orçamento?'))return
   busy=true
   try{
    show(await request(a,{token,fingerprint:q.fingerprint,name,consent,strokes:lines,reason:main.querySelector('[name=reason]').value}))
    toast('Decisão registrada. Baixe sua cópia.');window.scrollTo(0,0)
   }finally{busy=false}
  })
 }
 try{show(await request('read',{token}))}catch(err){main.textContent=err.message}
}
