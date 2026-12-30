import {input,select,area,popup,closePopup,toast,icon} from '../components/ui.js'
import {escape as e,formatDate} from '../utils/data.js'
import {models,fields,calculate,decimal,brl,item,payment} from './model.js'
import {btn,request,listen,pdfAction,documents,jpg,shareFile} from './view.js'
import {findCustomers,assign,share} from './page.js'
import {blankCosts,estimate,reprice} from './pricing.js'
import {costsPanel,showEstimate} from './costs.js'
import {sync} from './sync.js'
import {fullLinks} from './usage.js'

function update(obj,target){
 const parts=target.name.split('.'),last=parts.pop()
 for(const k of parts)obj=obj[k]
 obj[last]=target.type==='checkbox'?target.checked:target.value
}
async function compress(file){
 if(!file||file.size>15000000||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Selecione uma imagem JPEG, PNG ou WebP de até 15 MB.')
 const bitmap=await createImageBitmap(file)
 try{
  const canvas=document.createElement('canvas')
  for(const max of [1440,1152,850,640]){
   const factor=Math.min(1,max/Math.max(bitmap.width,bitmap.height))
   canvas.width=Math.max(1,Math.round(bitmap.width*factor));canvas.height=Math.max(1,Math.round(bitmap.height*factor))
   const ctx=canvas.getContext('2d')
   ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
   const data=canvas.toDataURL('image/jpeg',.8).split(',')[1]
   if(data.length<=327680)return data
  }
  throw Error('Escolha uma imagem menor.')
 }finally{bitmap.close()}
}

const section=(n,title,body,action='')=>`<section class="stack q-section"><div class="q-title"><small>0${n}</small><h2>${title}</h2>${action}</div>${body}</section>`
const money=(label,k,v)=>input(label,k,v,{inputmode:'decimal',max:16,placeholder:'0,00'})
function service(x,i){
 const k='items.'+i+'.'
 return `<div class="q-service">
 ${input('Descrição',k+'name',x.name,{max:500,placeholder:'Serviço ou material'})}
 ${money('Quantidade',k+'qty',x.qty)}${money('Valor unitário (R$)',k+'price',x.price)}
 <div><strong data-line="${i}"></strong><button class="icon-button" type="button" data-do="remove:${i}" aria-label="Remover serviço ${i+1}">${icon('trash-2',17)}</button></div>
 ${x.description||x.discount?`<small>${e(x.description)} ${x.discount?'Desconto '+e(x.discount+' '+x.kind):''}</small>`:''}</div>`
}
function photos(d,photoLimit){
 const picker=(label,name,attr,symbol)=>`<label class="button secondary q-file">${icon(symbol,18)}${label}<input type="file" accept="image/jpeg,image/png,image/webp" name="${name}" ${attr}></label>`
 return `<div class="actions">${d.photos.length<photoLimit?picker('Tirar foto','camera','capture="environment"','camera')+picker('Adicionar da galeria','gallery','multiple','image'):''}
 <small>${d.photos.length>photoLimit?`${d.photos.length} fotos preservadas · Limite atual de ${photoLimit}`:`${d.photos.length} de ${photoLimit} · Opcional`}</small></div>
 <div class="q-photos">${d.photos.map((x,i)=>`<div class="q-photo">
 <button type="button" data-do="zoom:${i}"><img src="${jpg(x.data)}" loading="lazy" alt="Ampliar foto ${i+1}"></button>
 ${input('Legenda','photos.'+i+'.caption',x.caption,{max:500})}
 <label class="check"><input type="checkbox" name="photos.${i}.show" ${x.show?'checked':''}>Incluir no PDF e no link</label>
 ${btn('drop:'+i,'Excluir foto',false,'trash-2')}</div>`).join('')}</div>`
}
function optional(d){
 return d.details.length?`<details ${d.details.some(x=>x.value)?'open':''}><summary>${e(d.details.map(x=>x.label).join(' e '))} (opcional)</summary><div class="form-grid">${d.details.map((x,i)=>input(e(x.label),'details.'+i+'.value',x.value,{max:500})).join('')}</div></details>`:''
}
export function editor(ctx,q,secret){
 const {photoLimit,costs}=ctx.usage
 const root=document.querySelector('#q-work'),d=q.doc,initialValidity=d.valid||d.issued
 let busy=false
 root.innerHTML=`<div class="q-strip"><div><h1>${q.number||'Novo orçamento'}</h1><small role="status">${q.number?'Rascunho · v'+q.version:'Rascunho'}</small></div>
 <div><small>Total</small><strong id="q-total"></strong></div>${btn('issue','Salvar orçamento',true,'check')}</div>
 <div class="panel" id="q-sheet"></div>`
 const box=root.querySelector('#q-sheet'),syncer=sync(ctx,q,root.querySelector('[role=status]'),secret)
 const el=sel=>root.querySelector(sel)
 function amount(){
  try{
   d.money=calculate(d)
   el('#q-total').textContent=brl(d.money.total)
   root.querySelectorAll('[data-line]').forEach(t=>t.textContent=brl(d.money.lines[t.dataset.line].total))
   el('#q-error').textContent=''
   showEstimate(el,q.costs,d.items.some(x=>x.price)?d.money.total:null)
  }catch(err){
   showEstimate(el,q.costs,null);el('#q-total').textContent='—';el('#q-error').textContent=err.message
   root.querySelectorAll('[data-line]').forEach(t=>t.textContent='—')
  }
 }
 function render(){
  const segments=[...new Set([...Object.keys(models),d.model])]
  box.innerHTML=section(1,'Cliente',`<div class="form-grid">
  ${input('Nome do cliente','client.name',d.client.name,{required:true,max:500})}
  ${input('Telefone (opcional)','client.phone',d.client.phone,{type:'tel',max:40})}
  ${select('Segmento','model',segments.map(x=>[x,x]),d.model)}
  <div class="actions">${q.customer?btn('unlink','Desvincular cliente'):ctx.crm?btn('new','Cadastrar no CRM',false,'user-round-plus'):''}</div></div>
  <div id="q-extra">${optional(d)}</div>`,btn('lookup','Buscar cliente',false,'users-round'))+
  section(2,'Serviços e valores',`<div id="q-items">${d.items.map(service).join('')}</div>
  <div>${btn('add','Adicionar serviço',false,'plus')}</div>
  <details ${d.discount?'open':''}><summary>Aplicar desconto</summary><div class="form-grid">
  ${money('Desconto','discount',d.discount)}${select('Tipo','kind',[['R$','Reais (R$)'],['%','Porcentagem (%)']],d.kind)}</div></details>${costs?costsPanel(q.costs||undefined,d.simple):''}<p role="alert" id="q-error"></p>`)+
  section(3,'Fotografias',`<div id="q-gallery">${photos(d,photoLimit)}</div>`)+
  section(4,'Condições do orçamento',`<details id="q-conditions"><summary>Validade, pagamento e observações</summary><div class="form-grid">
  ${input('Válido até','valid',d.valid,{type:'date'})}
  ${input('Condições de pagamento','conditions',d.conditions,{placeholder:'Ex. 50% de entrada e o restante na entrega',max:500})}</div>
  ${area('Observações adicionais (opcional)','notes',d.notes)}
  ${!d.simple?`<details><summary>Condições anteriores</summary><p>${e(payment(d))}</p><p>Entrada ${brl(d.money.deposit)} · Taxas ${brl(d.money.fee)} · ${e(d.count)} parcela(s)</p></details>`:''}
  <details><summary>Termos comerciais</summary><p class="prewrap">${e(d.terms)}</p></details></details>`)+
  section(5,'Assinatura e finalização',`<p>Salve sem assinatura ou apresente ao cliente para leitura e assinatura.</p>
  <details ${!d.company.name?'open':''}><summary>Emitente · ${e(d.company.name||'Completar nome')}</summary>${input('Profissional ou estabelecimento','company.name',d.company.name,{max:500})}<small>Emissão em ${formatDate(d.issued)}</small></details>
  <div class="actions">${btn('issue','Salvar orçamento',true,'check')}${documents}</div>
  <div class="actions">${ctx.links&&!fullLinks(ctx.usage)?btn('local','Assinar presencialmente',false,'pen-line'):''}${btn('draft','Gerenciar rascunho')}</div>`)
  amount()
 }
 function mark(){
  if(d.companySign)delete d.companySign
  if(d.simple)d.title=d.items[0]?.name||''
  amount();syncer.mark()
 }
 function choose(c){assign(q,c);render();mark()}
 async function lookup(){
  const dialog=popup('Buscar cliente',`<form class="stack">${input('Nome ou telefone','term',d.client.name)}<button type="submit" class="button primary">Pesquisar</button><div class="stack" id="q-results"></div></form>`)
  const result=dialog.querySelector('#q-results'),form=dialog.querySelector('form')
  let found=[]
  form.onsubmit=async ev=>{
   ev.preventDefault()
   result.textContent='Buscando…'
   try{
    found=await findCustomers(ctx,form.elements.term.value)
    result.innerHTML=found.map((x,i)=>btn(String(i),e(x.name)+' · '+e(x.phone||x.email||''))).join('')||'Nenhum cliente encontrado.'
   }catch(err){result.textContent=err.message}
  }
  listen(result,i=>{closePopup();choose(found[i])})
  form.requestSubmit()
 }
 async function register(){
  const {customerEditor,bindCustomerEditor}=await import('../pages/customers.js')
  const result=await customerEditor(ctx,null)
  const dialog=popup('Novo cliente',result.html.slice(result.html.indexOf('<form')))
  const form=dialog.querySelector('form')
  for(const k of ['name','phone','email'])form.elements[k].value=d.client[k]||''
  bindCustomerEditor({...ctx,go:path=>{
   const data=Object.fromEntries(new FormData(form))
   closePopup();choose({...data,id:path.split('/').pop()})
  }},null,result)
 }
 box.oninput=ev=>{
  const t=ev.target
  if(t.type==='file'||t.name==='model'||!t.name)return
  if(t.name==='target')return
  if(t.name.startsWith('costs.')){
   const candidate={...(q.costs||blankCosts())}
   const key=t.name.slice(6)
   candidate[key]=t.value
   try{estimate(candidate)}catch(error){
    t.value=(q.costs||blankCosts())[key]
    toast(error.message)
    return
   }
   q.costs=candidate
   showEstimate(el,q.costs,d.items.some(x=>x.price)&&!el('#q-error').textContent?d.money.total:null)
   syncer.mark();return
  }
  update(d,t);mark()
 }
 box.onchange=async ev=>{
  const t=ev.target
  if(t.name==='model'){
   if(d.details.some(x=>x.value)&&!confirm('Substituir os dados do segmento nesta proposta?')){t.value=d.model;return}
   d.model=t.value;d.details=fields(models[d.model]||[])
   el('#q-extra').innerHTML=optional(d);mark()
  }
  if(t.type!=='file'||!t.files.length)return
  busy=true;el('#q-gallery').inert=true
  try{
   if(d.photos.length+t.files.length>photoLimit)throw Error('Limite de '+photoLimit+' fotos.')
   for(const file of t.files){d.photos.push({data:await compress(file),show:false,caption:''});mark()}
  }catch(error){toast(error.message)}finally{el('#q-gallery').inert=false;el('#q-gallery').innerHTML=photos(d,photoLimit);busy=false}
 }
 listen(root,async key=>{
  if(busy)throw Error('Aguarde a operação atual.')
  const [a,i]=key.split(':')
  if(a==='suggest'||a==='target'){
   const target=a==='suggest'?estimate(q.costs).suggested:Number(decimal(el('[name=target]').value))
   if(!target)throw Error('Informe um valor positivo.')
   d.items=reprice(d,target)
   el('#q-items').innerHTML=d.items.map(service).join('')
   if(el('[name=target]'))el('[name=target]').value=''
   mark();toast('Valores unitários atualizados.');return
  }
  if(a==='lookup')return lookup()
  if(a==='new')return register()
  if(a==='unlink'){q.customer=null;d.client={};render();mark();return}
  if(a==='zoom')return popup('Fotografia',`<img src="${jpg(d.photos[i].data)}" alt="${e(d.photos[i].caption||'Fotografia')}">`)
  if(a==='drop'){d.photos.splice(i,1);el('#q-gallery').innerHTML=photos(d,photoLimit);mark();return}
  if(['add','remove'].includes(a)){
   if(a==='add'){
    if(d.items.length>=100)throw Error('Limite de 100 serviços.')
    d.items.push(item())
   }else d.items.splice(i,1)
   el('#q-items').innerHTML=d.items.map(service).join('')
   if(a==='add')el('[name="items.'+(d.items.length-1)+'.name"]').focus()
   mark();return
  }
  if(a!=='draft'){
   if(!d.client.name?.trim()){el('[name="client.name"]').focus();throw Error('Informe o nome do cliente.')}
   if(!d.company.name?.trim())throw Error('Complete o nome do emitente.')
   if(!d.valid){d.valid=initialValidity;el('[name=valid]').value=d.valid;mark()}
   if(d.valid<d.issued){el('#q-conditions').open=true;el('[name=valid]').focus();throw Error('Confira a validade do orçamento.')}
   if(!d.items.length||d.items.some(x=>!x.name.trim()||!x.price.trim()))throw Error('Preencha a descrição e o valor de cada serviço.')
   d.money=calculate(d)
  }
  busy=true;root.inert=true
  try{
   if(!q.revision)syncer.mark()
   await syncer.flush()
   if(['preview','print','pdf'].includes(a))return await pdfAction(a,q)
   if(a==='file')return await shareFile(q)
   const path='/app/orcamentos?id='+q.id
   if(a==='draft')return ctx.go(path+'&view=1')
   const issued=await request('issue',{id:q.id,revision:q.revision},ctx)
   await ctx.go(path,{replace:true})
   if(a==='local'){
    const updated=await request('share',{id:q.id,revision:issued.revision},ctx)
    await share(ctx,updated,true)
   }else toast('Orçamento salvo. Pendente de aprovação.')
  }finally{busy=false;root.inert=false}
 })
 render()
 if(q.local)syncer.mark()
}
