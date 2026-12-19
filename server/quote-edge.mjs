// Gera o ponto de entrada do Edge sem copiar credenciais ou manter outra versão das regras.
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8')
const version = name => JSON.parse(read('package-lock.json')).packages['node_modules/'+name].version
const handler = read('api/quotes.js').split('export default async function quotes')[0]
 .replace("from '@supabase/supabase-js'","from 'npm:@supabase/supabase-js@"+version('@supabase/supabase-js')+"'")
 .replace("from 'zod'","from 'npm:zod@"+version('zod')+"'")
 .replace("import('resend')","import('npm:resend@"+version('resend')+"')")
 .replaceAll('../src/', './src/')
const adapter = `
Deno.serve(async req=>{
 const headers=new Headers()
 const res={setHeader:(key,value)=>headers.set(key,value),end:s=>res.body=s}
 const incoming=Object.fromEntries(req.headers)
 incoming['x-vercel-forwarded-for']=req.headers.get('cf-connecting-ip')||req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()||'unknown'
 const env={VITE_SUPABASE_URL:Deno.env.get('SUPABASE_URL')}
 for(const k of ['SUPABASE_SERVICE_ROLE_KEY','AUTH_EMAIL_APP_ORIGIN','RESEND_API_KEY','QUOTE_EMAIL_FROM'])env[k]=Deno.env.get(k)
 await handle({headers:incoming,method:req.method,async *[Symbol.asyncIterator](){if(req.body)yield* req.body}},res,env)
 return new Response(res.body,{status:res.statusCode,headers})
})
`
const files=['src/quotes/model.js','src/quotes/ink.js','src/utils/data.js'].map(name=>({name,content:read(name)}))
console.log(JSON.stringify([{name:'index.ts',content:"import {Buffer} from 'node:buffer'\n"+handler+adapter},...files]))
