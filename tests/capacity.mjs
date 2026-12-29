// node tests/capacity.mjs — PostgreSQL em memória, uma conexão, sem rede nem cobrança.
import {PGlite} from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import {readFile,readdir} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {plans} from '../src/config/plans.js'
import {fresh,calculate,consent} from '../src/quotes/model.js'

const db=new PGlite()
const timings=new Map()
const sql=async(query,params=[])=>(await db.query(query,params)).rows
const scalar=async(query,params)=>Object.values((await sql(query,params))[0])[0]
async function measure(metric,fn){
 const start=performance.now()
 const result=await fn()
 if(!timings.has(metric))timings.set(metric,[])
 timings.get(metric).push(performance.now()-start)
 return result
}
const save=(org,i)=>measure('cadastro',()=>scalar("select save_customer($1,null,$2,null,null,null,'{}','{}',null)",[org,'qa_load_300_'+i]))
const round=n=>Math.round(n*100)/100
const startMemory=process.memoryUsage().rss
try{
 await db.exec(await readFile(new URL('../supabase/tests/auth-fixture.sql',import.meta.url),'utf8'))
 await db.exec(`
  create role service_role bypassrls;
  alter table auth.users add column email text,add column email_confirmed_at timestamptz,add column raw_user_meta_data jsonb;
  insert into auth.users(id) select gen_random_uuid() from generate_series(1,300-(select count(*)::int from auth.users));
  update auth.users set email=id::text||'@example.test',email_confirmed_at=now();
 `)
 const dir=new URL('../supabase/migrations/',import.meta.url)
 const files=(await readdir(dir)).filter(f=>f.endsWith('.sql')).sort()
 for(const file of files)await db.exec(await readFile(new URL(file,dir),'utf8'))
 const users=await sql('select id from auth.users order by id')
 assert.equal(users.length,300)
 const start=performance.now()
 const cpu=process.cpuUsage()
 for(const [i,{id:user}] of users.entries()){
  const name='qa_load_300_org_'+i
  const plan=plans[i%plans.length]
  await scalar("select set_config('request.jwt.claim.sub',$1,false)",[user])
  await db.exec('set role authenticated')
  assert.equal(await scalar('select register_session()'),true)
  const org=await measure('empresa',()=>scalar("select onboard($1,'QA','Outros',null,'[]')",[name]))
  await db.exec('reset role')
  await measure('ativacao',()=>sql("select apply_plan($1,$2,now()+interval '1 month')",[org,plan.id]))
  await db.exec('set role authenticated')
  const customer=await save(org,1)
  if(i===0){
   for(let n=2;n<=plan.customers;n++)await save(org,n)
   await assert.rejects(save(org,plan.customers+1),/Limite de clientes ativos atingido/)
  }
  const summary=await measure('equipe',()=>scalar("select team_command('list',jsonb_build_object('org',$1::uuid))",[org]))
  assert.equal(summary.seats,plan.seats)
  assert.equal(summary.limit,plan.customers)
  assert.equal(summary.used,1)
  assert.equal(summary.customers,i===0?300:1)
  const scoped=await measure('contagem_empresa',()=>scalar("select count(*)::int from customers where status='active' and organization_id=$1",[org]))
  assert.equal(scoped,summary.customers)
  const rows=await measure('contagem_apenas_rls',()=>scalar('select count(*)::int from customers where status=\'active\''))
  assert.equal(rows,summary.customers)
  await db.exec('reset role;set role service_role')
  const doc=fresh({org:{name}})
  doc.client.name='qa_load_300_1'
  Object.assign(doc.items[0],{name:'Serviço de teste',price:'25'})
  doc.money=calculate(doc)
  doc.agreement=consent
  const id=randomUUID()
  const command=(a,p)=>scalar('select quote_command($1,$2,$3,$4)',[a,org,user,JSON.stringify(p)])
  const issued=await measure('orcamento',async()=>{
   const draft=await command('save',{doc,customer,files:[],id,revision:0})
   assert.equal(draft.revision,1)
   return command('issue',{id,revision:1})
  })
  assert.equal(issued.state,'pending')
  assert.equal(issued.total,2500)
  await db.exec('reset role')
 }
 const elapsed=performance.now()-start
 const spent=process.cpuUsage(cpu)
 const totals=(await sql(`select (select count(*)::int from organizations) empresas,
  (select count(*)::int from subscriptions where status='active' and paid_until>now()) assinaturas,
  (select count(*)::int from auth.users) usuarios,
  (select count(distinct user_id)::int from account_sessions where revoked_at is null) usuarios_com_sessao,
  (select count(*)::int from customers where status='active') clientes,
  (select count(*)::int from quotes where state='pending') orcamentos`))[0]
 assert.deepEqual(totals,{empresas:300,assinaturas:300,usuarios:300,usuarios_com_sessao:300,clientes:599,orcamentos:300})
 console.log({...totals,migrations:files.length,conexoes_simultaneas:1,excesso_301:'bloqueado',
  segundos:round(elapsed/1000),cpu_segundos:round((spent.user+spent.system)/1e6),
  rss_inicial_MiB:round(startMemory/2**20),pico_rss_processo_MiB:round(process.resourceUsage().maxRSS/1024)})
 for(const [metric,times] of timings){
  times.sort((a,b)=>a-b)
  console.log(metric,{n:times.length,p95_ms:round(times[Math.ceil(times.length*.95)-1]),max_ms:round(times.at(-1))})
 }
}finally{await db.close()}
