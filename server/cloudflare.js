import {Buffer} from 'node:buffer'
import {createAuthEmailHandler} from '../api/auth-email.js'
import quotes from '../api/quotes.js'
import {pixHandler} from './pix-handlers.js'

const apiError=(status,error)=>Response.json({error},{status,headers:{'Cache-Control':'no-store'}})
const quoteLimit=3_500_000

async function quoteRequest(request,env){
  const headers=new Headers()
  let response
  const reply={
    statusCode:200,
    setHeader(name,value){headers.set(name,value)},
    end(body){response=new Response(body,{status:this.statusCode,headers})}
  }
  const req={
    method:request.method,
    headers:{
      'content-type':request.headers.get('content-type'),
      authorization:request.headers.get('authorization')
    },
    socket:{remoteAddress:request.headers.get('cf-connecting-ip')||'unknown'}
  }
  if(request.method==='POST'&&request.headers.get('content-type')?.split(';')[0]==='application/json'){
    if(Number(request.headers.get('content-length'))>quoteLimit)return apiError(413,'Reduza os anexos.')
    const reader=request.body?.getReader()
    const chunks=[]
    let total=0
    try{
      if(reader)for(;;){
        const {done,value}=await reader.read()
        if(done)break
        total+=value.length
        if(total>quoteLimit){
          await reader.cancel()
          return apiError(413,'Reduza os anexos.')
        }
        chunks.push(value)
      }
      req.body=JSON.parse(Buffer.concat(chunks).toString('utf8'))
    }catch{
      return apiError(422,'Revise os dados enviados.')
    }finally{
      reader?.releaseLock()
    }
  }
  await quotes(req,reply,env)
  return response
}

const page=/^\/(?:entrar|cadastro|confirmar|recuperar|redefinir|onboarding|termos|privacidade|proposta)\/?$/
const routes=new Map([
  ['/api/pix-create','create'],
  ['/pagamentos/pix','create'],
  ['/api/pix-status','status'],
  ['/api/mercadopago-webhook','webhook'],
  ['/webhooks/mercadopago','webhook']
])

async function route(request,env){
  const url=new URL(request.url)
  const path=url.pathname
  if(path==='/api/auth-email')return createAuthEmailHandler(env)(request)
  if(path==='/api/quotes')return quoteRequest(request,env)
  const pix=routes.get(path)??(/^\/pagamentos\/[^/]+$/.test(path)?'status':null)
  if(pix)return pixHandler(pix,env)(request)
  if(path.startsWith('/api/')||path.startsWith('/webhooks/')||path.startsWith('/pagamentos/')){
    return apiError(404,'Rota indisponível.')
  }
  if(!page.test(path)&&path!=='/app'&&!path.startsWith('/app/'))return env.ASSETS.fetch(request)
  if(!['GET','HEAD'].includes(request.method))return apiError(405,'Método inválido.')
  const source=await env.ASSETS.fetch(new Request(new URL('/',url),request))
  const response=new Response(source.body,source)
  response.headers.set('Cache-Control','private, no-store')
  if(!/^\/(termos|privacidade)\/?$/.test(path))response.headers.set('X-Robots-Tag','noindex, nofollow, noarchive')
  return response
}

export default {
  async fetch(request,env){
    const upstream=await route(request,env)
    const response=new Response(upstream.body,upstream)
    response.headers.set('X-Content-Type-Options','nosniff')
    response.headers.set('Referrer-Policy','no-referrer')
    response.headers.set('X-Frame-Options','DENY')
    response.headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()')
    response.headers.set('Strict-Transport-Security','max-age=63072000; includeSubDomains; preload')
    if(!response.headers.has('Content-Security-Policy')){
      response.headers.set('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'")
    }
    return response
  }
}
