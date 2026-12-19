import {PDFDocument,StandardFonts,rgb} from 'pdf-lib'
import {states,brl,decimal,totals,payment} from './model.js'
import {sections,when,jpg} from './view.js'
import {inkImage} from './ink.js'
import {formatDate} from '../utils/data.js'

export async function generate(q){
 const pdf=await PDFDocument.create(),d=q.doc,m=d.money,r=q.decision
 const regular=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold)
 const chars=new Set(regular.getCharacterSet())
 const clean=t=>Array.from(String(t).normalize('NFC').replaceAll('\u00a0',' '),c=>chars.has(c.codePointAt(0))?c:' ').join('')
 const ink=rgb(.09,.11,.2),grey=rgb(.29,.32,.42),pale=rgb(.94,.95,.98)
 const accent=rgb(.314,.235,.898)
 const img=new Image()
 img.src='/meucliente.svg'
 await img.decode()
 const canvas=document.createElement('canvas')
 canvas.width=canvas.height=144
 canvas.getContext('2d').drawImage(img,0,0,144,144)
 const logo=await pdf.embedPng(canvas.toDataURL())
 const ref=(q.number||'Prévia')+'  /  v'+q.version
 let page,y
 const print=(t,x,base,size=10,font=regular,c=ink,right=false)=>{
  const text=clean(t)
  page.drawText(text,{x:right?x-font.widthOfTextAtSize(text,size):x,y:base,font,size,color:c})
 }
 function wrap(t,width,size,font){
  const out=[]
  for(const line of String(t).split('\n')){
   let current=''
   for(const w of clean(line).split(/ +/)){
    if(font.widthOfTextAtSize((current+' '+w).trim(),size)>width&&current){out.push(current);current=''}
    if(current)current+=' '
    let used=font.widthOfTextAtSize(current,size)
    for(const ch of w){
     const cw=font.widthOfTextAtSize(ch,size)
     if(used+cw>width){out.push(current);current='';used=0}
     current+=ch;used+=cw
    }
   }
   out.push(current)
  }
  return out
 }
 function start(){
  page=pdf.addPage([595.28,841.89])
  page.drawImage(logo,{x:42,y:771,width:34,height:34})
  print('Meu',85,782,18,bold);print('Cliente',85+bold.widthOfTextAtSize('Meu',18),782,18,bold,accent)
  print('ORÇAMENTO',553,791,15,bold,ink,true)
  print(ref,553,774,10,bold,accent,true)
  rule(758)
  print(['draft','pending'].includes(q.state)?'Pendente de aprovação.':states[q.state],42,739,10,bold,accent)
  print('Emissão  '+formatDate(d.issued)+'     /     Validade  '+formatDate(d.valid),553,739,10,regular,grey,true)
  y=719
 }
 function rule(top){
  page.drawRectangle({x:42,y:top,width:511,height:1,color:pale})
 }
 function room(n){if(y-n<60)start()}
 function text(t,size=10,font=regular,c=ink){
  for(const l of wrap(t,509,size,font)){room(size+5);print(l,42,y-size,size,font,c);y-=size+4}
 }
 function heading(t){
  room(44);y-=8;text(t,11,bold,accent);y-=3
 }
 start()
 if(d.simple){
  text(d.company.name,15,bold)
  text('Cliente · '+d.client.name+(d.client.phone?'   /   '+d.client.phone:''),11,bold)
  text([d.model,...d.details.filter(x=>x.value).map(x=>x.label+' · '+x.value)].join('    /    '),10,regular,grey)
 }else{
  for(const [label,rows] of sections(d))if(rows.length){
   heading(label)
   for(const [key,v] of rows)text(key+' · '+v)
  }
 }
 function table(){
  room(54);y-=10
  page.drawRectangle({x:42,y:y-23,width:511,height:23,color:pale})
  print('Descrição',49,y-15,10,bold)
  ;['Quantidade','Valor unitário','Total'].forEach((k,i)=>print(k,[329,437,546][i],y-15,9,bold,grey,true))
  y-=29
 }
 table()
 for(const [i,it] of d.items.entries()){
  const row=m.lines[i]
  const extra=d.simple?'':[it.category,it.unit,row.cut?'Desconto '+brl(row.cut):''].filter(Boolean).join(' · ')
  const lines=wrap([it.name,it.description,extra].filter(Boolean).join('\n'),200,10,regular)
  if(y-60<Math.min(610,lines.length*14+10)){start();table()}
  ;[it.qty,brl(decimal(it.price)),brl(row.total)].forEach((v,j)=>print(v,[329,437,546][j],y-10,9,j===2?bold:regular,ink,true))
  for(const l of lines){
   if(y<76){start();table()}
   print(l,49,y-10,10);y-=14
  }
  y-=4;rule(y);y-=5
 }
 const rows=totals(m,d.simple)
 room(rows.length*16+22)
 for(const [k,v] of rows){
  const strong=k==='Total'
  if(strong)page.drawRectangle({x:42,y:y-28,width:511,height:28,color:accent})
  const c=strong?rgb(1,1,1):grey
  print(strong?'Valor total':k,49,y-(strong?18:11),strong?12:10,strong?bold:regular,c)
  print(v,546,y-(strong?19:11),strong?14:10,bold,c,true)
  y-=strong?32:16
 }
 if(payment(d))text('Pagamento · '+payment(d))
 if(d.simple&&d.notes){heading('Observações');text(d.notes)}
 const photos=d.photos.filter(x=>x.show)
 for(let i=0;i<photos.length;i+=2){
  const batch=await Promise.all(photos.slice(i,i+2).map(async x=>{
   const image=await pdf.embedJpg(jpg(x.data))
   return {image,size:image.scaleToFit(244,158),caption:wrap(x.caption,244,9,regular)}
  }))
  const height=Math.max(...batch.map(x=>x.size.height))
  const count=Math.max(...batch.map(x=>x.caption.length))
  room(height+count*12+(i?12:35))
  if(!i)heading('Fotografias')
  batch.forEach(({image,size,caption},j)=>{
   const x=42+267*j
   page.drawImage(image,{x,y:y-size.height,...size})
   caption.forEach((l,k)=>print(l,x,y-height-11-12*k,9,regular,grey))
  })
  y-=height+count*12+8
 }
 heading('Termos comerciais')
 for(const clause of d.terms.split(/\n\s*\n/)){
  const lines=clause.split('\n')
  room(28)
  if(lines.length>1)text(lines.shift(),9,bold)
  text(lines.join('\n'),9,regular,grey)
  y-=2
 }
 for(const [label,lines,name] of [['Responsável',d.companySign,d.company.owner],['Cliente',r?.strokes,r?.name]]){
  if(!lines)continue
  const client=label==='Cliente'
  const n=wrap(name||label,509,10,bold).length
  room((client?160:112)+n*14)
  heading('Assinatura eletrônica · '+label)
  if(client)text(d.agreement,9)
  const ink=await pdf.embedPng(inkImage(lines))
  page.drawImage(ink,{x:42,y:y-64,width:160,height:64})
  y-=68;text(name||label,10,bold)
  if(client)text(when(r.time)+' · Registro '+r.id,9,regular,grey)
 }
 if(r&&!r.consent){heading('Recusa · '+when(r.time));text(r.reason||'Sem motivo informado')}
 if(q.fingerprint)text('SHA-256 · '+q.fingerprint,8,regular,grey)
 pdf.getPages().forEach((p,i)=>{
  page=p;rule(49)
  print('Documento gerado pelo Meu Cliente — Gestão de clientes e orçamentos.',42,32,8,regular,grey)
  print(ref+'    ·    '+(i+1)+' / '+pdf.getPageCount(),553,32,8,bold,grey,true)
 })
 return pdf.save()
}
