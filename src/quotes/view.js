import './quotes.css'
import {escape as e,formatDate} from '../utils/data.js'
import {button,toast,input,area,skeleton,popup} from '../components/ui.js'
import {states,business,customer,info,totals,brl,decimal,payment} from './model.js'
import {pad,padHTML,validInk,inkImage} from './ink.js'

export const btn=(a,label,primary=false,symbol='')=>button(label,'button '+(primary?'primary':'secondary'),symbol,'type="button" data-do="'+a+'"')
export const jpg=s=>'data:image/jpeg;base64,'+s
export const when=time=>new Date(time).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' (Brasília)'
export const pairs=(labels,o)=>Object.entries(labels).filter(([k])=>o[k]).map(([k,v])=>[v,['issued','valid','start','end'].includes(k)?formatDate(o[k]):o[k]])
export function sections(d){
 if(d.simple)return [['Cliente',pairs(customer,d.client)],[d.model,d.details.filter(x=>x.value).map(x=>[x.label,x.value])],['Datas',pairs({issued:'Emissão',valid:'Validade'},d)]]
 return [['Empresa',pairs({...business,header:undefined,footer:undefined},d.company).filter(([k])=>k)],['Cliente',pairs(customer,d.client)],['Proposta',pairs(info,d)],
 [d.model,d.details.filter(x=>x.value).map(x=>[x.label,x.value])]]
}
export const summary=(m,simple)=>`<dl class="q-totals">${totals(m,simple).map(([k,v])=>`<div class="${k==='Total'?'q-total':''}"><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`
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
 if(ctx&&r.status===409&&result.error?.startsWith('Limite mensal')){
  const {usageFor,usagePanel}=await import('./usage.js')
  const host=document.querySelector('#quotes')
  const current=await usageFor(ctx).catch(()=>null)
  if(current&&host?.isConnected){
   const notice=host.querySelector('[data-quota-alert]')||document.createElement('div')
   notice.dataset.quotaAlert=''
   notice.innerHTML=usagePanel(current,true)
   host.prepend(notice)
  }
 }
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
export const pdfActions=btn('pdf','Baixar PDF',false,'download')+btn('print','Imprimir orçamento')
export const documents=`<details class="q-output"><summary>PDF, impressão e compartilhamento</summary><div class="actions">
 ${btn('preview','Gerar PDF',false,'file-text')}${btn('print','Imprimir orçamento')}${btn('file','Compartilhar orçamento',false,'share-2')}</div></details>`
async function printQuote(q){
 const paper=document.createElement('div')
 paper.id='q-print'
 paper.innerHTML='<h1>MeuCliente · Orçamento</h1>'+documentView(q)+'<footer>Documento gerado pelo Meu Cliente — Gestão de clientes e orçamentos.</footer>'
 document.querySelector('#q-print')?.remove()
 document.body.append(paper)
 document.body.classList.add('printing-quote')
 const cleanup=()=>{
  window.removeEventListener('afterprint',cleanup)
  paper.remove()
  if(!document.querySelector('#q-print'))document.body.classList.remove('printing-quote')
 }
 try{
  await Promise.all(Array.from(paper.querySelectorAll('img'),img=>img.decode()))
  window.addEventListener('afterprint',cleanup,{once:true})
  window.print()
  setTimeout(cleanup,60000)
 }catch{cleanup();throw Error('Não foi possível imprimir. Baixe o PDF e tente novamente.')}
}
const documentsByQuote=new WeakMap()
async function fileFor(q){
 const key=q.id+'|'+q.number+'|'+q.revision+'|'+q.state+'|'+q.fingerprint
 const last=documentsByQuote.get(q)
 if(last?.key===key)return last.file
 const {generate}=await import('./pdf.js')
 const name=(q.doc.client.name||'Cliente').trim().replace(/[^\p{L}\d]+/gu,'-').slice(0,60)
 const number=q.number?.split('-').at(-1)||'Previa'
 const file=new File([await generate(q)],'Orcamento-'+number+(q.version>1?'-v'+q.version:'')+'-'+name+'.pdf',{type:'application/pdf'})
 documentsByQuote.set(q,{key,file})
 return file
}
function openFile(file,download){
 const url=URL.createObjectURL(file),link=document.createElement('a')
 link.href=url
 if(download)link.download=file.name
 else{link.target='_blank';link.rel='noopener noreferrer'}
 link.click()
 setTimeout(()=>URL.revokeObjectURL(url),300000)
}
export async function pdfAction(a,q){
 if(a==='print')return printQuote(q)
 const file=await fileFor(q)
 if(a==='pdf')return openFile(file,true)
 const dialog=popup('Seu PDF está pronto',`<div class="stack"><p>${e(file.name)}</p><div class="actions">${btn('open','Visualizar PDF',true)}${btn('pdf','Baixar PDF')}</div></div>`)
 listen(dialog.querySelector('.stack'),key=>openFile(file,key==='pdf'))
}
export async function shareFile(q){
 const file=await fileFor(q),data={files:[file],title:'Orçamento '+q.number}
 let native=false
 try{native=Boolean(navigator.share&&navigator.canShare?.(data))}catch{ /* Baixar continua disponível. */ }
 const dialog=popup('Compartilhar orçamento',`<div class="stack"><p>${native?'Escolha o aplicativo no menu do dispositivo.':'Baixe o PDF e anexe ao WhatsApp ou e-mail.'}</p>
 ${native?btn('share','Compartilhar PDF',true,'share-2'):''}${btn('pdf','Baixar PDF')}</div>`)
 listen(dialog.querySelector('.stack'),async key=>{
  if(key==='pdf')return openFile(file,true)
  try{await navigator.share(data)}catch(error){if(error.name!=='AbortError')toast('Use o download para compartilhar o arquivo.')}
 })
}
export function documentView(q){
 const d=q.doc,m=d.money,r=q.decision
 return `<article class="panel stack q-paper">
 <div class="actions"><img class="q-logo" src="/meucliente.svg" alt="MeuCliente"><strong>${e(q.number||'Prévia')} · v${q.version}</strong><span class="pill" data-status="${q.state==='approved'?'done':q.state}">${states[q.state]}</span></div>
 <h2>${e(d.simple?d.company.name:d.title||'Orçamento')}</h2>
 ${sections(d).map(([title,rows])=>rows.length?`<section><h3>${e(title)}</h3>${rows.map(([k,v])=>`<p><b>${e(k)}</b> · ${e(v)}</p>`).join('')}</section>`:'').join('')}
 <section><h3>Composição</h3>${d.items.map((x,i)=>`<div class="q-line"><strong>${i+1}. ${e(x.name)} · ${brl(m.lines[i].total)}</strong><p>${e(x.description)}</p><small>${e(d.simple?x.qty+' × '+brl(decimal(x.price)):lineInfo(x,m.lines[i]))}</small></div>`).join('')}</section>
 ${summary(m,d.simple)}
 ${payment(d)?`<section><h3>Pagamento</h3><p>${e(payment(d))}</p></section>`:''}
 ${d.simple&&d.notes?`<section><h3>Observações</h3><p>${e(d.notes)}</p></section>`:''}
 ${d.photos.filter(x=>x.show).map(x=>`<figure><img src="${jpg(x.data)}" alt="${e(x.caption||'Anexo')}"><figcaption>${e(x.caption)}</figcaption></figure>`).join('')}
 <section><h3>Termos comerciais</h3><p>${e(d.terms)}</p></section>
 ${d.companySign?`<section><h3>Responsável · ${e(d.company.owner)}</h3><img alt="Assinatura da empresa" src="${inkImage(d.companySign)}"></section>`:''}
 ${r?`<section><h3>${states[q.state]} · ${when(r.time)}</h3>${r.consent?`<p>${e(d.agreement)}</p><img alt="Assinatura do cliente" src="${inkImage(r.strokes)}"><strong>${e(r.name)}</strong><p>Registro ${r.id}</p>`:`<p>${e(r.reason)}</p>`}</section>`:''}
 ${q.fingerprint?`<small>SHA-256 · ${e(q.fingerprint)}</small>`:''}</article>`
}

function decisionView(q,step){
 const approval=step==='approve'
 const title=!step?'Sua decisão':approval?'Confirmar aprovação':'Confirmar recusa'
 const fields=approval?`
  <p>Ao assinar, você aprova esta versão pelo valor acima. A empresa registrará seu nome, assinatura e horário do aceite.</p>
  ${input('Nome completo do assinante','signer','',{autocomplete:'name',required:true,min:3})}
  <label class="check"><input type="checkbox" name="consent" required>${e(q.doc.agreement)}</label>
  ${padHTML}`:step?`
  <p>Deseja recusar esta versão do orçamento? A empresa receberá sua decisão.</p>
  ${area('Motivo opcional','reason','',500)}`:'<p>Confira os serviços e as condições antes de decidir. Não encaminhe este link.</p>'
 return `<h2 tabindex="-1">${title}</h2>
 <p>Versão ${q.version} · Total <strong class="q-decision-total">${brl(q.total)}</strong></p>
 ${fields}
 <div class="actions q-decision-actions">${step?
  btn(step,approval?'Confirmar assinatura':'Confirmar recusa',true)+btn('back','Voltar'):
  btn('choose-approve','Aprovar orçamento',true)+btn('choose-refuse','Recusar orçamento')}</div>`
}

export async function proposal(root){
 document.title='Orçamento · MeuCliente'
 const token=location.hash.slice(1)
 const inPerson=new URLSearchParams(location.search).get('presencial')==='1'
 const current=()=>location.hash.slice(1)===token
 root.innerHTML='<main id="principal" class="q-public stack"></main>'
 const main=root.querySelector('main')
 window.addEventListener('hashchange',()=>{
  if(!current()){
   main.replaceChildren()
   location.reload()
  }
 })
 function unavailable(status,submitting=false){
  const gone=status===410
  const title=gone?'Link indisponível':status===409?'Orçamento atualizado':status===429?'Aguarde um minuto':submitting?'Não foi possível confirmar sua decisão':'Não foi possível abrir o orçamento'
  const message=gone?'O link é inválido, venceu ou foi revogado. Solicite um novo link à empresa.':
   status===409?'Consulte a situação atual antes de continuar.':
   status===429?'Houve muitas tentativas. Tente novamente em um minuto.':
   submitting?'Confira sua conexão e consulte a situação antes de tentar novamente.':'Confira sua conexão e tente novamente.'
  main.innerHTML=`<section class="panel stack q-unavailable" role="alert"><h1 tabindex="-1">${title}</h1>
   <p>${message}</p>${gone?'':btn('retry',submitting?'Consultar situação':'Tentar novamente',true)}</section>`
  main.querySelector('h1').focus()
  listen(main,load)
 }
 async function load(){
  if(!/^[a-f0-9]{64}$/.test(token))return unavailable(410)
  main.innerHTML=skeleton()
  try{
   const q=await request('read',{token})
   if(current())show(q)
  }catch(err){if(current())unavailable(err.status)}
 }
 function show(q){
  const decided=q.state==='approved'?'Orçamento aprovado com sucesso!':'Recusa registrada.'
  main.innerHTML=`<h1>Orçamento</h1>
   ${q.decision?`<section class="panel stack q-result" role="status" tabindex="-1">
    <h2>${decided}</h2><p>A empresa já pode consultar sua decisão. Guarde uma cópia do documento.</p>
    <small>Versão ${q.version} · ${when(q.decision.time)}</small></section>`:''}
   ${documentView(q)}
   ${q.state==='pending'?'<section class="panel stack q-decision"></section>':''}
   <div class="actions">${pdfActions}</div>`
  const box=main.querySelector('.q-decision')
  let lines=[],busy=false,step=''
  function choose(next,focus=true){
   lines=[]
   step=next
   box.innerHTML=decisionView(q,step)
   if(step==='approve')pad(box,v=>{
    lines=v
    if(v.length)document.querySelector('#toast').classList.remove('shown')
   })
   if(focus)box.querySelector('h2').focus()
  }
  if(box)choose(inPerson?'approve':'',false)
  listen(main,async (a,b)=>{
   if(busy||!current())return
   if(['pdf','print'].includes(a))return pdfAction(a,q)
   if(!box)return
   if(a==='choose-approve')return choose('approve')
   if(a==='choose-refuse')return choose('refuse')
   if(a==='back')return choose('')
   if(!step||a!==step)return
   const payload={token,fingerprint:q.fingerprint}
   if(a==='approve'){
    const name=box.querySelector('[name=signer]').value.trim()
    const consent=box.querySelector('[name=consent]').checked
    if(!consent||name.length<3||!validInk(lines))throw Error('Informe seu nome, aceite os termos e assine na área indicada.')
    Object.assign(payload,{name,consent,strokes:lines})
   }else payload.reason=box.querySelector('[name=reason]').value.trim()
   if(!navigator.onLine)throw Error('Sem conexão. Reconecte-se para confirmar sua decisão.')
   busy=true
   box.inert=true
   box.setAttribute('aria-busy','true')
   b.textContent='Registrando…'
   try{
    const result=await request(a,payload)
    if(!current())return
    show(result)
    main.querySelector('.q-result')?.focus()
    window.scrollTo(0,0)
   }catch(err){
    // Uma falha de transporte pode ocorrer depois da gravação. Só consultar, nunca reenviar.
    if(current())unavailable(err.status,true)
   }
  })
 }
 await load()
}
