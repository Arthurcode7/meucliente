import {PGlite} from '@electric-sql/pglite'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile,readdir} from 'node:fs/promises'

test('Super admin • consultas, privacidade e faturamento',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 const root=new URL('../supabase/',import.meta.url)
 await db.exec(await readFile(new URL('tests/auth-fixture.sql',root),'utf8'))
 await db.exec(`
  create role service_role bypassrls;
  alter table auth.users add column email text,add column email_confirmed_at timestamptz,
    add column raw_user_meta_data jsonb,add column last_sign_in_at timestamptz;
  update auth.users set email=left(id::text,1)||'@example.test',email_confirmed_at=now();
 `)
 for(const f of (await readdir(new URL('migrations/',root))).filter(f=>f.endsWith('.sql')).sort()){
  await db.exec(await readFile(new URL('migrations/'+f,root),'utf8'))
 }
 const value=async(query,args=[])=>Object.values((await db.query(query,args)).rows[0])[0]
 const [owner,other,admin]=(await db.query('select id from auth.users order by id')).rows.map(u=>u.id)
 async function act(id){
  await db.exec('reset role')
  await value("select set_config('request.jwt.claim.sub',$1,false)",[id])
  await db.exec('set role authenticated')
  assert.equal(await value('select register_session()'),true)
 }
 const read=(section,filters={})=>value('select admin_read($1,$2)',[section,JSON.stringify(filters)])
 await db.query('insert into platform_admins(user_id) values ($1)',[admin])
 await act(owner)
 const org=await value("select onboard('Estúdio Teste','Pessoa Um','Outros',null,'[]')")
 const location=()=>value("select set_business_location($1,'São Luís','Centro','ma')",[org])
 await location()
 await act(other)
 const second=await value("select onboard('Oficina QA','Pessoa Dois','Oficina mecânica',null,'[]')")
 await t.test('oficina sem privilégio não lê o painel, exporta ou edita outra cidade',async()=>{
  const denied=e=>e.code==='42501'
  for(const section of ['dashboard','companies','detail','payments','audit','alerts','export'])
   await assert.rejects(read(section,{org}),denied)
  await assert.rejects(location(),denied)
  await assert.rejects(db.query('select * from mc_admin_read.companies'),denied)
  await db.exec('reset role;set role anon')
  await assert.rejects(read('dashboard'),denied)
 })
 await db.exec('reset role')
 const reserve=async(orgId,userId,plan)=>value("select reserve_plan_pix($1,$2,'production',gen_random_uuid(),$3,'qa@example.test')",[orgId,userId,plan])
 const invoice=await reserve(org,owner,'professional')
 await db.query("select apply_pix_snapshot($1,'4321','production',1490,'approved',now(),null)",[invoice.id])
 const unpaid=await reserve(second,other,'individual')
 await db.query("update pix_payments set created_at=now()-interval '2 days',expires_at=now()-interval '1 day' where id=$1",[unpaid.id])
 await reserve(second,other,'individual')
 await act(admin)
 await t.test('receita e MRR usam só pagamentos confirmados',async()=>{
  const dashboard=await read('dashboard')
  assert.equal(dashboard.total,2)
  assert.equal(dashboard.revenue,1490)
  assert.equal(dashboard.previous,0)
  assert.equal(dashboard.mrr,1490)
  assert.equal(dashboard.paid,1)
  assert.equal(dashboard.months.length,6)
  assert.equal(dashboard.months.at(-1).revenue,1490)
  assert.equal((await read('payments')).received,1490)
  for(const status of ['paid','expired','pending'])assert.equal((await read('payments',{status})).total,1)
  assert.equal((await read('payments',{plan:'professional',q:'4321'})).total,1)
  assert.equal((await read('payments',{to:'2000-01-01'})).total,0)
  assert.ok((await read('alerts')).total>0)
 })
 await t.test('filtros, ficha completa e exportação auditada',async()=>{
  for(const filters of [{status:'paid'},{plan:'professional'},{segment:'Outros'},{city:'são Luís'},{q:'pessoa um'}]){
   const data=await read('companies',filters)
   assert.equal(data.total,1)
   assert.equal(data.rows[0].id,org)
  }
  const detail=await read('detail',{org})
  assert.equal(detail.company.uf,'MA')
  assert.equal(detail.members[0].role,'owner')
  assert.equal(detail.payments[0].provider_id,'4321')
  assert.equal((await read('export',{city:'São Luís'})).total,1)
  assert.ok((await read('audit')).rows.some(e=>e.action==='export'))
 })
})
