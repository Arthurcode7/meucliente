import {input,select,area,popup,closePopup,toast} from '../components/ui.js'
import {escape as e} from '../utils/data.js'
import {categories,units,item,models,fields,customer,business,info,payments,clauses,calculate,brl} from './model.js'
import {pdfAction,pdfActions,btn,documentView,listen,request,jpg,summary} from './view.js'
import {pad,padHTML,validInk,inkImage} from './ink.js'
import {findCustomers,assign} from './page.js'
import {sync} from './sync.js'

const mount=()=>document.querySelector('#q-work')
const options=(label,name,values,v)=>select(label,name,values.map(x=>[x,x]),v)
const grid=body=>'<div class="form-grid">'+body+'</div>'
const money=(label,key,value)=>input(label,key,value,{inputmode:'decimal',max:16})
function group(labels,obj,path=''){
 return grid(Object.entries(labels).map(([k,v])=>['notes','description'].includes(k)?area(v,path+k,obj[k]):
 input(v,path+k,obj[k],{type:['issued','valid','start','end'].includes(k)?'date':k==='email'?'email':'text',max:500})).join(''))
}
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
const upload=(label,name,attr='')=>`<label>${label}<input type="file" name="${name}" accept="image/jpeg,image/png,image/webp" ${attr}></label>`
const company=d=>group(business,d.company,'company.')+upload('Logotipo','logo')+
 (d.logo?`<div class="actions"><img alt="Logo" class="q-logo" src="${jpg(d.logo)}">${btn('removeLogo','Remover logo')}</div>`:'')+
 grid(options('Estilo do PDF','style',['Clássico','Moderno','Minimalista'],d.style)+input('Cor principal','color',d.color,{type:'color'}))
const terms=d=>'<p>Modelo comercial editável. Revise as cláusulas para o seu serviço e respeite os direitos do consumidor.</p>'+area('Termos comerciais','terms',d.terms,12000)+btn('reset','Usar modelo inicial')
const method=d=>options('Pagamento','method',payments,d.method)+area('Condições adicionais','conditions',d.conditions)
export function settings(ctx,p){
 const root=mount()
 function render(){
  root.innerHTML=`<section class="panel stack"><h1>Personalizar orçamentos</h1>
  <p>Os padrões valem para novos documentos. Preencha apenas informações necessárias.</p>
  ${company(p)}${input('Validade em dias (1 a 365)','days',p.days,{type:'number'})}${method(p)}${terms(p)}
  <h2>Biblioteca de termos</h2>
  ${p.templates.map((x,i)=>input('Modelo '+(i+1),'templates.'+i+'.name',x.name)+area('Cláusulas','templates.'+i+'.terms',x.terms,12000)+`<div class="actions">${btn('use:'+i,'Definir como padrão')}${btn('del:'+i,'Remover modelo')}</div>`).join('')}
  <div class="actions">${btn('add','Copiar termos para biblioteca')}${btn('defaults','Salvar padrões',true)}</div></section>`
 }
 render()
 root.oninput=ev=>{if(ev.target.type!=='file')update(p,ev.target)}
 root.onchange=async ev=>{
  if(ev.target.name==='logo')try{p.logo=await compress(ev.target.files[0]);render()}catch(err){toast(err.message)}
 }
 listen(root,async key=>{
  const [a,i]=key.split(':')
  if(a==='removeLogo')p.logo=''
  if(a==='reset'&&confirm('Substituir os termos padrão?'))p.terms=clauses
  if(a==='add'&&p.templates.length>=20)throw Error('Limite de 20 modelos.')
  if(a==='add')p.templates.push({name:'Modelo '+(p.templates.length+1),terms:p.terms})
  if(a==='del')p.templates.splice(i,1)
  if(a==='use')p.terms=p.templates[i].terms
  if(a==='defaults'){
   await request(a,{preferences:p,logo:p.logo},ctx)
   toast('Padrões salvos.');return ctx.go('/app/orcamentos')
  }
  render()
 })
}
const steps=['Empresa','Cliente','Proposta','Segmento','Itens','Pagamento','Fotos','Termos','Revisão']
const discount=(x,path='')=>money('Desconto',path+'discount',x.discount)+options('Tipo de desconto',path+'kind',['R$','%'],x.kind)
function lines(d){
 return `<datalist id="q-units">${units.map(x=>'<option>'+x+'</option>').join('')}</datalist>`+
 d.items.map((x,i)=>{
  const k='items.'+i+'.'
  return `<section class="stack q-box"><div class="panel-heading"><h3>Item ${i+1}</h3><strong data-line="${i}"></strong></div>
  ${input('Produto ou serviço',k+'name',x.name)}${area('Descrição detalhada',k+'description',x.description)}
  ${grid(options('Categoria',k+'category',categories,x.category)+input('Unidade ou medida personalizada',k+'unit',x.unit).replace('<input','<input list="q-units"')+
   money('Quantidade',k+'qty',x.qty)+money('Valor unitário (R$)',k+'price',x.price)+discount(x,k))}
  <div class="actions">${i?btn('up:'+i,'Subir'):''}${i<d.items.length-1?btn('down:'+i,'Descer'):''}${btn('dup:'+i,'Duplicar item')}${btn('remove:'+i,'Remover item')}</div></section>`
 }).join('')+btn('add','Adicionar item',false,'plus')
}
const photos=d=>`<p>Até 6 fotos. Apenas as selecionadas aparecem para o cliente e no PDF.</p>
 ${grid(upload('Galeria','gallery','multiple')+upload('Fotografar','camera','capture="environment"'))}
 ${d.photos.map((x,i)=>`<section class="stack q-box"><img alt="Foto ${i+1}" src="${jpg(x.data)}">
 ${input('Legenda','photos.'+i+'.caption',x.caption)}<label class="check"><input type="checkbox" name="photos.${i}.show" ${x.show?'checked':''}>Incluir no documento</label>${btn('drop:'+i,'Excluir foto')}</section>`).join('')}`
function signCompany(d,accept){
 const dialog=popup('Assinatura do responsável','<div class="stack">'+padHTML+btn('sign','Confirmar assinatura',true)+'</div>')
 let lines=[]
 pad(dialog,l=>{lines=l})
 listen(dialog.querySelector('.stack'),()=>{
  if(!validInk(lines))throw Error('Assine na área indicada.')
  d.companySign=lines;closePopup();accept()
 })
}
export function editor(ctx,q,prefs,secret){
 const root=mount(),d=q.doc
 let step=0,busy=false
 const choices=[...Object.entries(models).map(([name,fields])=>({name,fields})),...prefs.models]
 root.innerHTML=`<div class="stack"><div><h1>${q.number||'Novo orçamento'}</h1><small role="status">${q.number?'Versão '+q.version:'Número gerado ao salvar'}</small></div>
 <div id="q-mobile-summary"></div><nav aria-label="Etapas" class="q-steps"></nav>
 <div class="q-grid"><section class="panel stack" id="q-step"></section>
 <aside class="panel stack q-side"><h3>Resumo da proposta</h3><div id="q-sum"></div>${btn('save','Salvar rascunho')}${btn('view','Gerenciar rascunho')}</aside></div></div>`
 const box=root.querySelector('#q-step'),status=root.querySelector('[role=status]'),syncer=sync(ctx,q,status,secret)
 function amount(){
  const sum=root.querySelector('#q-sum')
  try{
   d.money=calculate(d);root.querySelector("#q-mobile-summary").textContent="Total · "+brl(d.money.total);sum.innerHTML=summary(d.money)
   root.querySelectorAll('[data-line]').forEach(el=>{el.textContent=brl(d.money.lines[el.dataset.line].total)})
  }catch(err){root.querySelector("#q-mobile-summary").textContent=err.message;sum.textContent=err.message;root.querySelectorAll('[data-line]').forEach(el=>el.textContent='—')}
 }
 function content(){
  switch(step){
   case 0:return company(d)
   case 1:return `<div class="actions">${input('Buscar no cadastro','lookup')}${btn('lookup','Buscar cliente')}${btn('new','Novo cliente')}</div><div id="q-results" class="stack"></div>
    <p>${q.customer?'Cliente vinculado. Ajustes abaixo valem apenas para esta proposta.':'Busque ou cadastre um cliente para emitir.'}</p>${group(customer,d.client,'client.')}`
   case 2:return group(info,d)
   case 3:return options('Modelo','model',choices.map(x=>x.name),d.model)+d.details.map((x,i)=>`<div class="q-box stack">${input('Campo '+(i+1),'details.'+i+'.label',x.label)}${area('Informação','details.'+i+'.value',x.value)}${btn('erase:'+i,'Remover campo')}</div>`).join('')+
    `<div class="actions">${btn('field','Adicionar campo')}${btn('model','Salvar modelo de campos')}</div>`
   case 4:return lines(d)
   case 5:return grid(discount(d)+money('Taxas adicionais','fee',d.fee)+money('Entrada','deposit',d.deposit)+input('Parcelas do saldo','count',d.count,{type:'number'})+input('Vencimentos','due',d.due,{max:500}))+method(d)
   case 6:return photos(d)
   case 7:return (prefs.templates.length?select('Modelo de termos','template',[['','Escolha um modelo'],...prefs.templates.map((t,i)=>[i,t.name])]):'')+terms(d)+
    (d.companySign?`<img alt="Assinatura" src="${inkImage(d.companySign)}">${btn('clear','Remover assinatura')}`:btn('sign','Assinar como responsável (opcional)'))
   case 8:try{d.money=calculate(d);return documentView(q)+'<div class="actions">'+pdfActions+btn('issue','Emitir orçamento',true)+'</div>'}catch(err){return e(err.message)}
  }
 }
 function render(){
  root.querySelector('nav').innerHTML=steps.map((s,i)=>`<button type="button" data-do="step:${i}" ${i===step?'aria-current="step"':''}>${i+1}. ${s}</button>`).join('')
  box.innerHTML=`<h2 tabindex="-1">${steps[step]}</h2>${content()}<div class="actions">${step?btn('back','Anterior'):''}${step<8?btn('next','Continuar',true):''}</div>`
  amount()
 }
 function save(signed=false){if(!signed&&d.companySign){delete d.companySign;toast('Conteúdo alterado. Assine novamente como responsável.')}syncer.mark();render()}
 async function choose(c){assign(q,c);save()}
 root.oninput=ev=>{
  const t=ev.target
  if(['lookup','model','template'].includes(t.name)||t.type==='file')return
  if(d.companySign){delete d.companySign;toast('Conteúdo alterado. Assine novamente como responsável.')}
  update(d,t);amount();syncer.mark()
 }
 root.onchange=async ev=>{
  const t=ev.target
  try{
   if(t.name==='model'){
    if(!d.details.some(x=>x.value)||confirm('Substituir os campos desta proposta?')){
     d.model=t.value;d.details=fields(choices[t.selectedIndex].fields);save()
    }else render()
   }
   if(t.name==='template'&&t.value!==''&&confirm('Substituir os termos da proposta?')){d.terms=prefs.templates[t.value].terms;save()}
   if(t.type==='file'){
    busy=true
    if(t.name==='logo')d.logo=await compress(t.files[0])
    else{
     if(d.photos.length+t.files.length>6)throw Error('Limite de seis fotos por orçamento.')
     for(const file of t.files){d.photos.push({data:await compress(file),show:false,caption:''});syncer.mark()}
    }
    save()
   }
  }catch(err){toast(err.message);render()}finally{if(t.type==='file')busy=false}
 }
 let found=[]
 listen(root,async key=>{
  if(busy)throw Error('Aguarde a operação atual.')
  const [a,i]=key.split(':'),n=Number(i)
  if(['step','next','back'].includes(a)){
   step=a==='step'?n:step+(a==='next'?1:-1)
   render();box.querySelector('h2').focus({preventScroll:true});root.scrollIntoView({block:'start'});return
  }
  if(a==='lookup'){
   found=await findCustomers(ctx,box.querySelector('[name=lookup]').value)
   if(step===1)box.querySelector('#q-results').innerHTML=found.map((x,j)=>btn('select:'+j,e(x.name)+' · '+e(x.phone||x.email||''))).join('')||'Nenhum cliente ativo encontrado.'
   return
  }
  if(a==='select')return choose(found[n])
  if(a==='new'){
   const {customerEditor,bindCustomerEditor}=await import('../pages/customers.js')
   const result=await customerEditor(ctx,null)
   const dialog=popup('Novo cliente',result.html.slice(result.html.indexOf('<form')))
   bindCustomerEditor({...ctx,go:async path=>{
    const form=dialog.querySelector('form')
    const data=Object.fromEntries(new FormData(form))
    closePopup();await choose({...data,id:path.split('/').pop()})
   }},null,result)
   return
  }
  if(a==='model'){
   const name=prompt('Nome do novo modelo de campos')?.trim()
   if(!name||choices.some(x=>x.name===name))throw Error('Escolha um nome novo.')
   const option={name,fields:d.details.map(x=>x.label)}
   const models=[...prefs.models,option]
   await request('defaults',{preferences:{...prefs,models},logo:prefs.logo},ctx)
   prefs.models=models;choices.push(option);d.model=name;toast('Modelo salvo.')
  }
  if(a==='sign')return signCompany(d,()=>save(true))
  if(a==='clear')delete d.companySign
  if(a==='reset'&&confirm('Substituir os termos?'))d.terms=clauses
  if(a==='removeLogo')d.logo=''
  if(a==='drop')d.photos.splice(n,1)
  if(a==='field'&&d.details.length>=60)throw Error('Limite de 60 campos.')
  if(['dup','add'].includes(a)&&d.items.length>=100)throw Error('Limite de 100 itens.')
  if(a==='field')d.details.push({label:'',value:''})
  if(a==='erase')d.details.splice(n,1)
  if(a==='add')d.items.push(item())
  if(a==='dup')d.items.splice(n,0,{...d.items[n]})
  if(a==='remove')d.items.splice(n,1)
  if(a==='up'||a==='down')d.items.splice(n+(a==='up'?-1:1),0,d.items.splice(n,1)[0])
  if(['pdf','preview'].includes(a))return pdfAction(a,q)
  if(['issue','save','view'].includes(a)){
   if(a==='issue'&&!confirm('Congelar esta versão para aprovação? Mudanças posteriores exigirão uma nova versão.'))return
   busy=true;box.inert=true
   try{
    syncer.mark();await syncer.flush()
    if(a==='view')return ctx.go('/app/orcamentos?id='+q.id+'&view=1')
    if(a==='issue'){
     await request(a,{id:q.id,revision:q.revision},ctx)
     return ctx.go('/app/orcamentos?id='+q.id,{replace:true})
    }
    toast('Rascunho salvo.')
   }finally{busy=false;box.inert=false}
   return
  }
  save()
 })
 render()
 if(q.local)syncer.mark()
}
