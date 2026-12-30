// Exige cluster PostgreSQL local de teste com papéis Supabase e permissão CREATEDB.
// PGPORT=55491 PGUSER=postgres TEST_ACCOUNT=true node tests/quota-concurrency.mjs
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {readFile,readdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'

assert.equal(process.env.TEST_ACCOUNT,'true')
const run=promisify(execFile)
const target=['-h','127.0.0.1']
const name='qa_quota_'+randomUUID().replaceAll('-','')
const root=new URL('../supabase/',import.meta.url)
const sql=async text=>(await run('psql',[...target,'-XqAt','-v','ON_ERROR_STOP=1','-d',name,'-c',text])).stdout.trim()
await run('createdb',[...target,name])
try{
 const fixture=await readFile(new URL('tests/auth-fixture.sql',root),'utf8')
 await sql(fixture.replace(/^create role .*;$/gm,'')+`
  alter table auth.users add column email text, add column email_confirmed_at timestamptz, add column raw_user_meta_data jsonb;`)
 for(const file of (await readdir(new URL('migrations/',root))).filter(f=>f.endsWith('.sql')).sort()){
  await sql(await readFile(new URL('migrations/'+file,root),'utf8'))
 }
 const owner='10000000-0000-4000-8000-000000000001'
 const org=await sql(`set request.jwt.claim.sub='${owner}';select onboard('QA','Responsável','Outros',null,'[]')`)
 await sql(`select apply_plan('${org}','individual',now()+interval '1 month')`)
 const command=(action,payload)=>`quote_command('${action}','${org}','${owner}',${payload})`
 const save=command('save',`jsonb_build_object('id',gen_random_uuid(),'revision',0,'files','[]'::jsonb,'doc',
  jsonb_build_object('photos','[]'::jsonb,'money','{"total":100}'::jsonb,'issued',current_date,
   'valid',current_date+7,'client','{"name":"QA"}'::jsonb))`)
 const race=async(statement,error)=>{
  const results=await Promise.all([0,1].map(i=>sql(`begin; select ${statement.replace('OFFSET_SLOT',String(i))};select pg_sleep(0.5);commit`)))
  assert.deepEqual(results.map(x=>JSON.parse(x).error||'ok').sort(),['ok',error].sort())
  console.log(error,'OK — uma transação aceita e uma bloqueada')
 }
 await sql(`select ${save} from generate_series(1,29)`)
 await race(save,'quota_quotes')
 assert.equal(await sql('select count(*) from quotes'),'30')
 await sql(`select ${command('issue',"jsonb_build_object('id',id,'revision',revision)")} from quotes`)
 const share=command('share',`jsonb_build_object('id',id,'revision',revision,'hash',encode(sha256(convert_to(gen_random_uuid()::text,'utf8')),'hex'))`)
 await sql(`select ${share} from quotes order by id limit 9`)
 await race(`${share} from (select id,revision from quotes order by id offset (9+OFFSET_SLOT) limit 1) target`,'quota_links')
 assert.equal(await sql('select count(*) from quotes where token_hash is not null'),'10')
 for(const [plan,cap] of [['individual',300],['professional',750],['business',1500]]){
  await sql(`select apply_plan('${org}','${plan}',now()+interval '1 month');
   set request.jwt.claim.sub='${owner}';
   insert into customers(organization_id,name)
   select '${org}','QA '||i from generate_series((select count(*)::int+1 from customers),${cap}) i`)
  await assert.rejects(sql(`set request.jwt.claim.sub='${owner}';set role authenticated;
   select save_customer('${org}',null,'QA adicional',null,null,null,'{}','{}',null)`),/Limite de clientes ativos atingido/)
  assert.equal(await sql("select count(*) from customers where status='active'"),String(cap))
  console.log(plan,cap,'clientes ativos e próximo bloqueado')
 }
}finally{
 await run('dropdb',[...target,name])
}
