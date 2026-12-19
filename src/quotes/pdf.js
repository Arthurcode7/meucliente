import {PDFDocument,StandardFonts,rgb} from 'pdf-lib'
import {states,brl,decimal,totals} from './model.js'
import {sections,when,jpg} from './view.js'
import {inkImage} from './ink.js'
import {formatDate} from '../utils/data.js'

export async function generate(q){
 const pdf=await PDFDocument.create(),d=q.doc,m=d.money,r=q.decision
 const regular=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold)
 const chars=new Set(regular.getCharacterSet())
 const clean=t=>Array.from(String(t).normalize('NFC').replaceAll('\u00a0',' '),c=>chars.has(c.codePointAt(0))?c:' ').join('')
 const ink=rgb(.09,.11,.2),grey=rgb(.29,.32,.42),pale=rgb(.94,.95,.98)
 const color=rgb(...d.color.slice(1).match(/../g).map(v=>parseInt(v,16)/255))
 const classic=d.style==='Clássico',minimal=d.style==='Minimalista'
 const accent=classic?ink:color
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
  page.drawRectangle({x:42,y:803,width:minimal?48:511,height:classic?1:4,color:accent})
  print('ORÇAMENTO',42,778,15,bold);print(ref,553,779,11,bold,ink,true)
  print(states[q.state]+(q.state==='approved'?'':' · Sem aprovação'),42,759,10,bold,grey)
  print('Emissão '+formatDate(d.issued)+'   /   Validade '+formatDate(d.valid),553,759,9,regular,grey,true)
  y=735
 }
 function room(n){if(y-n<60)start()}
 function text(t,size=10,font=regular,c=ink){
  for(const l of wrap(t,508,size,font)){room(size+6);print(l,42,y-size,size,font,c);y-=size+5}
 }
 function heading(t){
  room(58);y-=10
  if(!minimal)page.drawRectangle({x:42,y:y-21,width:511,height:23,color:pale})
  page.drawRectangle({x:42,y:y-21,width:3,height:23,color:accent})
  print(t,54,y-14,11,bold);y-=29
 }
 async function image(src,w,h,png=false){
  const img=await (png?pdf.embedPng(src):pdf.embedJpg(src))
  const size=img.scaleToFit(w,h)
  room(size.height+18);y-=size.height
  page.drawImage(img,{x:42,y,...size});y-=7
 }
 start()
 if(d.logo)await image(jpg(d.logo),140,54)
 text(d.company.name||'Empresa',18,bold)
 if(d.company.header)text(d.company.header,10,regular,grey)
 text(d.title||'Proposta comercial',13,regular,grey)
 for(const [title,rows] of sections(d))if(rows.length){
  heading(title)
  for(const [label,v] of rows){
   if(title==='Empresa'&&(label==='Cabeçalho'||label==='Rodapé'))continue
   text(label+' · '+v)
  }
 }
 function table(){
  heading('Itens e serviços')
  print('Item / unidade',42,y-9,9,bold)
  ;['Qtd.','Unitário','Desconto','Total'].forEach((k,j)=>print(k,[253,351,450,553][j],y-9,9,bold,grey,true))
  y-=20
 }
 room(100);table()
 d.items.forEach((it,i)=>{
  if(y<102){start();table()}
  const row=m.lines[i]
  const name=wrap((i+1)+'. '+it.name,148,10,bold)
  print(name.shift(),42,y-10,10,bold)
  ;[it.qty,brl(decimal(it.price)),brl(row.cut),brl(row.total)].forEach((v,j)=>print(v,[253,351,450,553][j],y-10,8,j===3?bold:regular,ink,true))
  y-=15
  for(const l of name)text(l,10,bold)
  text(it.category+' · '+it.unit+(it.description?' — '+it.description:''),9,regular,grey);y-=6
 })
 room(80+17*totals(m).length);heading('Resumo financeiro')
 for(const [k,v] of totals(m)){
  const strong=k==='Total'
  room(19);print(k,42,y-12,10,strong?bold:regular);print(v,553,y-12,strong?13:10,bold,ink,true);y-=17
 }
 heading('Pagamento · '+d.method)
 if(d.due)text('Vencimentos · '+d.due)
 if(d.conditions)text(d.conditions)
 heading('Termos e condições');text(d.terms)
 for(const photo of d.photos.filter(x=>x.show)){
  room(340);heading('Anexo fotográfico');await image(jpg(photo.data),508,260);text(photo.caption)
 }
 for(const [label,lines,name] of [['Responsável',d.companySign,d.company.owner],['Cliente',r?.strokes,r?.name]]){
  if(!lines)continue
  room(250);heading('Assinatura eletrônica · '+label)
  if(label==='Cliente'){text(d.agreement);text(when(r.time)+' · Registro '+r.id,9)}
  await image(inkImage(lines),225,90,true);text(name||label,10,bold)
 }
 if(r&&!r.consent){heading('Recusa · '+when(r.time));text(r.reason||'Sem motivo informado')}
 if(d.company.footer)text(d.company.footer,9,regular,grey)
 if(q.fingerprint)text('SHA-256 · '+q.fingerprint,8,regular,grey)
 pdf.getPages().forEach((p,i)=>{
  page=p
  page.drawRectangle({x:42,y:50,width:511,height:1,color:pale})
  print('Documento gerado pelo Meu Cliente',42,33,8,regular,grey)
  print(ref+'    ·    '+(i+1)+' / '+pdf.getPageCount(),553,33,8,bold,grey,true)
 })
 return pdf.save()
}
