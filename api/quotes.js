import {createClient} from '@supabase/supabase-js'
import {createHash,randomBytes} from 'node:crypto'
import {z} from 'zod'
import {business,customer,info,categories,calculate,consent,photoLimit,clauses} from '../src/quotes/model.js'
import {validInk} from '../src/quotes/ink.js'

const str=z.string().max(500),long=z.string().max(12000),date=z.iso.date(),num=z.string().max(16)
const optionalDate=z.union([date,z.literal('')]).optional()
const labels=obj=>Object.fromEntries(Object.keys(obj).map(k=>[k,str.optional()]))
const party=z.object(labels(business)),kind=z.enum(['%','R$'])
const common={company:party,method:str.optional(),conditions:long,terms:long,simple:z.boolean().optional()}
const fields=z.array(z.object({label:str,value:long})).max(60)
const line=z.object({name:str,description:long,qty:num,unit:str,category:z.enum(categories),price:num,kind,discount:num})
const axis=z.int().min(0).max(1000)
const ink=z.array(z.array(z.tuple([axis,axis])).min(1).max(5000)).max(150).refine(validInk)
const photo=z.string().max(327680).base64().refine(s=>{
 const b=Buffer.from(s,'base64')
 if(b.length<12||b.length>245760||b.readUInt16BE(0)!==65496||b.readUInt16BE(b.length-2)!==65497)return false
 for(let i=2;i+9<b.length&&b[i]===255;){
  if([192,193,194].includes(b[i+1]))return b.readUInt16BE(i+5)<=1800&&b.readUInt16BE(i+7)<=1800
  i+=2+b.readUInt16BE(i+2)
 }
 return false
})

const doc=z.object({...common,...labels(info),issued:date,valid:optionalDate,start:optionalDate,end:optionalDate,description:long.optional(),notes:long.optional(),
 client:z.object({...labels(customer),notes:long.optional()}),items:z.array(line).max(100),details:fields,model:str,
 photos:z.array(z.object({caption:str,show:z.boolean(),data:photo.optional(),digest:z.string().regex(/^[0-9a-f]{64}$/).optional()})).max(Math.max(6,photoLimit)),
 count:num,discount:num,fee:num,kind,deposit:num,due:str.optional()})
const id=z.uuid(),fingerprint=z.string().regex(/^[a-f0-9]{64}$/)
const change=z.object({id,revision:z.int().nonnegative()})
const amount=z.string().regex(/^(?:[0-9]{1,10}(?:[.,][0-9]{0,2})?)?$/)
const costs=z.object({
 materials:amount,labor:amount,other:amount,rate:amount,mode:z.enum(['margin','markup'])
}).strict().refine(c=>c.mode!=='margin'||Number(c.rate.replace(',','.'))<100)
const schemas={
 recovery:z.object({}),notify:z.object({id,token:fingerprint}),
 list:z.object({offset:z.int().min(0).max(1000000).default(0),archive:z.enum(['no','yes','all']).default('no'),term:str.optional(),sort:z.enum(['new','old','low','high']).optional(),customer:id.optional(),from:date.optional(),to:date.optional(),min:z.int().optional(),max:z.int().optional(),status:z.enum(['draft','pending','approved','refused','expired','cancelled']).optional()}),
 get:z.object({id}),
 save:change.extend({doc,costs:costs.optional(),customer:id.nullable(),source:id.optional()}),
 issue:change,cancel:change,revoke:change,share:change,archive:change,
 read:z.object({}),approve:z.object({fingerprint,consent:z.literal(true),name:str.trim().min(3),strokes:ink}),
 refuse:z.object({fingerprint,reason:str.optional()})
}
const sha=v=>createHash('sha256').update(v).digest('hex')
function pack(p){
 const d=p.doc
 delete d.company.header
 delete d.company.footer
 if(d.simple){
  d.title=d.items[0]?.name.trim()||''
  d.terms=clauses
  d.count='1';d.fee='';d.deposit='';delete d.method;delete d.due
  for(const item of d.items){item.discount='';item.kind='R$'}
 }
 d.valid=d.valid||null
 d.money=calculate(d)
 d.agreement=consent
 p.files=[]
 function store(data,slot){
  p.files.push({data,slot})
  return sha(Buffer.from(data,'base64'))
 }

 d.photos=d.photos.map(({data,digest,caption,show},slot)=>{
  if(!data&&(!digest||!p.revision))throw Error('Reabra o orçamento e confira as fotos.')
  return {caption,show,slot,digest:data?store(data,slot):digest}
 })
}
function unpack(q){
 const clean=s=>s?.replace(/\s/g,'')||''

 if(!q.doc||!q.files)return q
 const d=q.doc

 d.valid=d.valid||''
 for(const x of d.photos)x.data=clean(q.files[x.slot])
 delete q.files
 return q
}
// Contrato de leitura comercial. Novos atributos internos não entram automaticamente.
function commercial(q){
 const pick=(obj,keys)=>Object.fromEntries(keys.split(' ').filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]))
 const d=q.doc
 const out=pick(q,'number version issued valid total state fingerprint')
 out.doc={
  ...pick(d,'simple title issued valid start end category professional description notes model terms agreement conditions method due companySign'),
  client:pick(d.client,'name'),
  company:pick(d.company,'name legal owner phone whats email'),
  details:d.details.map(x=>pick(x,'label value')),
  items:d.items.map(x=>pick(x,'name description qty unit category price')),
  money:pick(d.money,'gross discount fee deposit total balance installments lines groups'),
  photos:d.photos.filter(x=>x.show).map(x=>pick(x,'show caption data'))
 }
 if(q.decision)out.decision=pick(q.decision,'id time name consent strokes hash reason')
 if(q.staff)Object.assign(out,pick(q,'staff id revision expires archived'),{events:[]})
 return out
}
const errors={
 quota_quotes:[409,'Limite mensal de orçamentos atingido.'],
 quota_links:[409,'Limite mensal de links de aprovação atingido.'],
 quota_photos:[422,'Limite de fotos do plano atingido.'],
 quota_costs:[403,'Custos e lucro estão disponíveis a partir do plano Profissional.'],
 denied:[403,'Sem permissão para esta empresa.'],invalid:[422,'Confira os campos, a validade e a situação do orçamento.'],
 rate:[429,'Muitas tentativas. Aguarde um minuto.'],gone:[410,'Orçamento ou link indisponível, revogado ou vencido.'],
 conflict:[409,'Outra alteração foi registrada. Reabra o orçamento antes de continuar.']}
export async function handle(req,res,env,client){
 res.setHeader('Cache-Control','private, no-store')
 function send(code,payload){res.statusCode=code;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(payload))}
 const fail=(code,msg)=>send(code,{error:msg})
 try{
  if(req.method!=='POST')return fail(405,'Use POST.')
  if(req.headers['content-type']?.split(';')[0]!=='application/json')return fail(415,'Use JSON.')
  let body=req.body
  if(body===undefined){
   let size=0
   const chunks=[]
   for await(const chunk of req){size+=chunk.length;if(size>3500000)return fail(413,'Reduza os anexos.');chunks.push(chunk)}
   body=JSON.parse(Buffer.concat(chunks).toString())
  }
  if(Buffer.byteLength(JSON.stringify(body))>3500000)return fail(413,'Reduza os anexos ou o texto.')
  const a=body?.a
  if(typeof a!=='string'||!Object.hasOwn(schemas,a))return fail(400,'Ação inválida.')
  const admin=client||createClient(env.VITE_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
  const remote=['read','approve','refuse'].includes(a)
  let org=null,actor_id=null,token
  if(!remote){
   const jwt=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]
   const user=jwt&&(await admin.auth.getUser(jwt)).data.user
   if(!user)return fail(401,'Entre na conta novamente.')
   const scoped=client||createClient(env.VITE_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{
    global:{headers:{Authorization:'Bearer '+jwt}},auth:{persistSession:false,autoRefreshToken:false}
   })
   if((await scoped.rpc('session_allowed')).data!==true)return fail(401,'Sessão encerrada. Entre novamente.')
   org=id.parse(body.org);actor_id=user.id
  }
  const p=schemas[a].parse(body)
  if(remote){
   if(!fingerprint.safeParse(body.token).success)return fail(...errors.gone)
   p.hash=sha(body.token)
   p.bucket=sha(req.headers['x-vercel-forwarded-for']||req.socket?.remoteAddress||'unknown')
  }
  const canMail=Boolean(env.RESEND_API_KEY&&env.QUOTE_EMAIL_FROM&&/^https:\/\/[a-z0-9.-]+$/i.test(env.AUTH_EMAIL_APP_ORIGIN))
  if(a==='notify'){
   if(!canMail)return fail(503,'Envio por e-mail indisponível.')
   token=p.token;p.hash=sha(token);delete p.token
  }
  if(a==='share'){token=randomBytes(32).toString('hex');p.hash=sha(token)}
  if(a==='save'){
   try{pack(p)}catch(err){return fail(422,err.message)}
  }
  const run=async(action,params)=>{
   const {data,error}=await admin.rpc('quote_command',{a:action,org,actor_id,p:params})
   if(error?.code==='23503')return {error:'invalid'}
   if(error)throw Error('db')
   return unpack(data)
  }
  if(a==='issue'){
   const q=await run('validate_issue',{id:p.id})
   if(q.error)return fail(...errors[q.error])
   if(q.revision!==p.revision)return fail(...errors.conflict)
   const d=q.doc
   if(!d.company.name?.trim()||!d.client.name?.trim()||!d.terms.trim()||!d.items.length||
     d.items.some(x=>!x.name.trim()||!x.price||!x.unit.trim())||d.valid<d.issued||d.end&&d.start>d.end||calculate(d).total!==q.total)
    return fail(422,'Confira empresa, nome do cliente, datas, itens com preço e termos.')
  }
  if(a==='save'&&p.doc.photos.length>photoLimit){
   const old=await run('get',{id:p.source||p.id})
   if(!old.doc||p.doc.photos.some(x=>!old.doc.photos.some(y=>y.digest===x.digest)))return fail(422,'Limite de '+photoLimit+' fotos.')
  }
  const result=await run(a,p)
  if(result.error){if(result.error==='rate')res.setHeader('Retry-After','60');return fail(...errors[result.error])}
  if(a==='notify'){
   if(!z.email().safeParse(result.recipient).success)return fail(422,'O e-mail do cliente está inválido.')
   const {Resend}=await import('resend')
   const url=env.AUTH_EMAIL_APP_ORIGIN+'/proposta#'+token
   const mail=await new Resend(env.RESEND_API_KEY).emails.send({
    from:env.QUOTE_EMAIL_FROM,to:result.recipient,subject:'Orçamento '+result.number+' · MeuCliente',
    text:'Consulte o seu orçamento em '+url+' . Este link é individual. Não o encaminhe.',
    html:'<p>Olá! Seu orçamento '+result.number+' está disponível.</p><p><a href="'+url+'">Conferir orçamento</a></p><p>Este link é individual. Não o encaminhe.</p>'
   },{idempotencyKey:'quote-'+p.hash})
   if(mail.error||!mail.data?.id)return fail(502,'O provedor não confirmou o envio. Use o link.')
   return send(200,{accepted:true})
  }
  if(a==='save')result.digests=p.doc.photos.map(x=>x.digest)
  if(remote)return send(200,commercial(result))
  if(result.staff)return send(200,{...commercial(result),token})
  send(200,{...result,token,canMail:a==='share'&&canMail})
 }catch(err){
  if(err instanceof SyntaxError||err instanceof z.ZodError)return fail(422,'Revise os dados, limites de texto, assinatura e fotos.')
  fail(503,'Orçamentos indisponíveis. Confira a conexão e a configuração do servidor.')
 }
}
export default async function quotes(req,res,env=process.env){
 const {SUPABASE_SERVICE_ROLE_KEY,VITE_SUPABASE_URL}=env
 if(SUPABASE_SERVICE_ROLE_KEY||!VITE_SUPABASE_URL)return handle(req,res,env)
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('Content-Type','application/json')
 const fail=(status,error)=>{res.statusCode=status;res.end(JSON.stringify({error}))}
 if(req.method!=='POST')return fail(405,'Use POST.')
 if(req.headers['content-type']?.split(';')[0]!=='application/json')return fail(415,'Use JSON.')
 try{
  const payload=JSON.stringify(req.body)
  if(!payload)return fail(400,'Use JSON.')
  if(Buffer.byteLength(payload)>3500000)return fail(413,'Reduza os anexos ou o texto.')
  const target=new URL('/functions/v1/quotes',VITE_SUPABASE_URL)
  if(target.protocol!=='https:'||!target.hostname.endsWith('.supabase.co'))throw Error()
  const headers={'Content-Type':'application/json'}
  if(req.headers.authorization)headers.Authorization=req.headers.authorization
  const response=await fetch(target,{method:'POST',headers,redirect:'error',body:payload,signal:AbortSignal.timeout(22000)})
  if(response.status===429)res.setHeader('Retry-After','60')
  const data=await response.json()
  if(!response.ok&&!data.error)throw Error()
  res.statusCode=response.status
  res.end(JSON.stringify(data))
 }catch{return fail(503,'Orçamentos indisponíveis. Tente novamente.')}
}
