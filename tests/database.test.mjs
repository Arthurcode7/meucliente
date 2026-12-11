import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const fixture=new URL('../supabase/tests/auth-fixture.sql',import.meta.url)
const migration=new URL('../supabase/migrations/20261207000100_initial.sql',import.meta.url)
const pixMigration=new URL('../supabase/migrations/20261210235727_mercado_pago_pix.sql',import.meta.url)
const pixRollback=new URL('../supabase/rollbacks/mercado_pago_pix.sql',import.meta.url)
const a='10000000-0000-4000-8000-000000000001'
const b='20000000-0000-4000-8000-000000000002'
const member='30000000-0000-4000-8000-000000000003'

test('migration PostgreSQL com duas empresas e papéis do Supabase',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 await db.exec(await readFile(fixture,'utf8'))
 await db.exec(await readFile(migration,'utf8'))
 await db.exec('create role service_role bypassrls')
 await db.exec(await readFile(pixMigration,'utf8'))
 const sql=async(text,params=[]) => (await db.query(text,params)).rows
 const one=async(text,params=[]) => (await sql(text,params))[0]?.value
 async function act(user) {
  await db.exec('reset role')
  await sql("select set_config('request.jwt.claim.sub',$1,false)",[user??''])
  await db.exec(user?'set role authenticated':'set role anon')
 }
 const onboard=async(name,fields=[])=>one("select onboard($1,'Responsável','Outros',null,$2::jsonb) as value",[name,JSON.stringify(fields)])
 const save=async(org,{id=null,name='Contato Teste',values={},tags=[],updated=null}={})=>one(
  'select save_customer($1,$2,$3,$4,$5,$6,$7::jsonb,$8::uuid[],$9) as value',[org,id,name,'+12025550100','contato@example.invalid','Observação de teste',JSON.stringify(values),tags,updated])
 const search=(org,term='',tag=null)=>sql('select * from search_customers($1,$2,null,$3,$4,0,20)',[org,term,tag,'name'])
 const owned=async(org)=>one('select export_customers($1) as value',[org])
 const denied=error=>error.code==='42501'
 let orgA,orgB,customerA,customerB,fieldA,fieldB,tagA,tagB,interaction
 await t.test('bloqueia leitura e RPCs privadas para anônimos',async()=>{
  await act(null)
  await assert.rejects(sql('select * from customers'),denied)
  await assert.rejects(onboard('Anônimo'),denied)
  await assert.rejects(search(a),denied)
 })
 await t.test('onboarding idempotente e provisionamento do plano',async()=>{
  await act(a)
  orgA=await onboard('Empresa A',[{name:'Preferência',type:'text'}])
  assert.equal(await onboard('Empresa duplicada'),orgA)
  assert.equal(await one('select count(*)::int as value from organizations'),1)
  assert.equal(await one('select customer_limit as value from subscriptions'),300)
  assert.equal(await one('select role as value from organization_members'),'owner')
  await act(b)
  orgB=await onboard('Empresa B',[{name:'Tipo',type:'select',options:['A','B']}])
  assert.notEqual(orgA,orgB)
  fieldB=await one('select id as value from custom_field_definitions')
  tagB=await one("insert into tags(organization_id,name,color) values($1,'B exclusiva','#eeeeee') returning id as value",[orgB])
  customerB=await save(orgB,{name:'Cliente B',values:{[fieldB]:'B'},tags:[tagB]})
 })
 await t.test('grava cliente, tags e campos de forma atômica e pesquisa por dados reais',async()=>{
  await act(a)
  fieldA=await one('select id as value from custom_field_definitions')
  tagA=await one("insert into tags(organization_id,name,color) values($1,'VIP teste','#cccccc') returning id as value",[orgA])
  customerA=await save(orgA,{name:'Cliente A',values:{[fieldA]:'Azul'},tags:[tagA]})
  for(const term of ['Cliente A','202 555-0100','contato@example.invalid','vip teste']) {
   assert.equal((await search(orgA,term))[0].id,customerA)
  }
  assert.equal((await search(orgA,'',tagA)).length,1)
  assert.equal((await search(orgA,'%')).length,0)
  await assert.rejects(save(orgA,{values:{[fieldA]:false}}),/Valor inválido/)
  await assert.rejects(save(orgA,{values:{[fieldB]:'B'}}),/Campos alterados/)
  await assert.rejects(save(orgA,{tags:[tagB]}),error=>error.code==='23503')
  assert.equal((await search(orgA)).length,1)
  await sql('update custom_field_definitions set required=true where id=$1',[fieldA])
  await assert.rejects(save(orgA),/campo obrigatório/)
  const updated=await one('select updated_at::text as value from customers where id=$1',[customerA])
  await save(orgA,{id:customerA,name:'Renomeado',values:{[fieldA]:'Verde'},tags:[tagA],updated})
  await assert.rejects(save(orgA,{id:customerA,name:'Versão antiga',values:{[fieldA]:'Azul'},updated}),/Cliente alterado/)
 })
 await t.test('mantém valores desativados e exporta dados somente da empresa titular',async()=>{
  await sql('update custom_field_definitions set active=false where id=$1',[fieldA])
  await assert.rejects(sql('delete from custom_field_definitions where id=$1',[fieldA]),denied)
  const updated=await one('select updated_at::text as value from customers where id=$1',[customerA])
  await save(orgA,{id:customerA,name:'Mantém histórico',tags:[tagA],updated})
  const data=await owned(orgA)
  assert.deepEqual(data.customers.map(record=>record.id),[customerA])
  assert.equal(data.customers[0].values[fieldA],'Verde')
  assert.equal(data.customers[0].tags[0],'VIP teste')
  await assert.rejects(owned(orgB),denied)
 })
 await t.test('registra e edita atendimentos com precisão decimal e integridade de empresa',async()=>{
  interaction=await one("insert into interactions(organization_id,customer_id,title,status,occurred_on,amount) values($1,$2,'Manutenção','done',current_date,123.45) returning id as value",[orgA,customerA])
  assert.equal(await one('select amount::text as value from interactions where id=$1',[interaction]),'123.45')
  await sql("update interactions set title='Atendimento editado' where id=$1",[interaction])
  assert.equal(await one('select title as value from interactions where id=$1',[interaction]),'Atendimento editado')
  assert.equal(Number(await one('select count_recently_served($1) as value',[orgA])),1)
  await assert.rejects(sql("insert into interactions(organization_id,customer_id,title,status,occurred_on) values($1,$2,'Cruzado','pending',current_date)",[orgA,customerB]),error=>error.code==='23503')
  await assert.rejects(sql("insert into interactions(organization_id,customer_id,title,status,occurred_on) values($1,$2,'Outra empresa','pending',current_date)",[orgB,customerB]),denied)
 })
 await t.test('bloqueia leitura, alteração, exclusão e escalada entre empresas',async()=>{
  assert.equal((await search(orgB)).length,0)
  assert.equal(Number(await one('select count_recently_served($1) as value',[orgB])),0)
  for(const [table,column,id] of [['organizations','id',orgB],['customers','id',customerB],['profiles','id',b],['custom_field_definitions','id',fieldB],['tags','id',tagB],['subscriptions','organization_id',orgB],['organization_members','organization_id',orgB],['custom_field_values','organization_id',orgB],['customer_tags','organization_id',orgB]]) {
   assert.deepEqual(await sql(`select id from ${table} where ${column}=$1`,[id]),[])
  }
  assert.deepEqual(await sql("update customers set status='archived' where id=$1 returning id",[customerB]),[])
  assert.deepEqual(await sql('delete from customers where id=$1 returning id',[customerB]),[])
  await assert.rejects(save(orgB),denied)
  await assert.rejects(sql("update organization_members set role='owner'"),denied)
  await assert.rejects(sql('update subscriptions set customer_limit=999'),denied)
  await assert.rejects(sql('update organizations set owner_id=$1',[b]),denied)
  await assert.rejects(sql("insert into tags(organization_id,name,color) values($1,'Cruzado','#123456')",[orgB]),denied)
  await act(b)
  assert.deepEqual(await sql('select * from interactions where id=$1',[interaction]),[])
  assert.deepEqual(await sql("update interactions set title='Outro' where id=$1 returning id",[interaction]),[])
  assert.deepEqual(await sql('delete from interactions where id=$1 returning id',[interaction]),[])
  assert.equal((await search(orgB)).length,1)
 })
 await t.test('distingue colaborador, responsável e operações destrutivas',async()=>{
  await db.exec('reset role')
  await sql("insert into organization_members(organization_id,user_id,role) values($1,$2,'member')",[orgA,member])
  await sql('update subscriptions set customer_limit=1 where organization_id=$1',[orgA])
  await act(member)
  assert.equal((await search(orgA)).length,1)
  await assert.rejects(owned(orgA),denied)
  await assert.rejects(sql("select update_settings($1,'Perfil','Empresa','Outros',null)",[orgA]),denied)
  await assert.rejects(sql("insert into custom_field_definitions(organization_id,name,type) values($1,'Campo','text')",[orgA]),denied)
  await act(a)
  await assert.rejects(save(orgA),/Limite de clientes/)
  await sql("update customers set status='archived' where id=$1",[customerA])
  const substitute=await save(orgA,{name:'Substituto'})
  await assert.rejects(sql("update customers set status='active' where id=$1",[customerA]),/Limite de clientes/)
  await sql('delete from customers where id=$1',[substitute])
  await sql("update customers set status='active' where id=$1",[customerA])
  const extra=await one("insert into interactions(organization_id,customer_id,title,status,occurred_on) values($1,$2,'Adicional','pending',current_date) returning id as value",[orgA,customerA])
  await sql('delete from interactions where id=$1',[extra])
  assert.deepEqual(await sql('select id from interactions where id=$1',[extra]),[])
  await sql('delete from customers where id=$1',[customerA])
  assert.deepEqual(await sql('select id from interactions where id=$1',[interaction]),[])
  assert.equal((await owned(orgA)).customers.length,0)
  await assert.rejects(sql("select delete_account('não')"),/Confirmação inválida/)
  await sql("select delete_account('EXCLUIR')")
  assert.deepEqual(await sql('select id from organizations'),[])
  await act(b)
  assert.equal((await owned(orgB)).customers[0].id,customerB)
 })
 await t.test('Pix isola pagamento, protege auditoria e aplica estados em ordem', async()=>{
  await db.exec('set role service_role')
  const pix=await one(
   `insert into pix_payments (organization_id,request_key,mode,amount_cents,payer_email,expires_at)
    values ($1,gen_random_uuid(),'sandbox',590,'contato@example.invalid',now()+interval '24 hours') returning id as value`,
   [orgB]
  )
  async function deliver(digest,status,date,amount=590) {
   await sql("insert into pix_webhook_events (event_key,provider_id,payload) values ($1,'12345','{}') on conflict do nothing",[digest])
   return sql("select apply_pix_snapshot($1,'12345','sandbox',$2,$3,$4,$5)",[pix,amount,status,date,digest])
  }
  const event='a'.repeat(64)
  await deliver(event,'approved','2026-12-10T10:00:10Z')
  await deliver(event,'cancelled','2026-12-10T10:00:20Z')
  await deliver('b'.repeat(64),'pending','2026-12-10T10:00:01Z')
  await assert.rejects(deliver('c'.repeat(64),'approved','2026-12-10T10:00:30Z',100),/divergente/)
  assert.equal(await one('select count(*)::int as value from pix_webhook_events where processed_at is not null'),2)
  await act(member)
  assert.deepEqual(await sql('select id from pix_payments where id=$1',[pix]),[])
  await act(b)
  assert.equal(await one('select status as value from pix_payments where id=$1',[pix]),'approved')
  await assert.rejects(sql('select payer_email from pix_payments'),denied)
  await assert.rejects(sql('update pix_payments set amount_cents=1'),denied)
  await assert.rejects(sql('select * from pix_webhook_events'),denied)
  await assert.rejects(sql('select apply_pix_snapshot(null,null,null,null,null,null,null)'),denied)
  await act(null)
  await assert.rejects(sql('select id from pix_payments'),denied)
  await db.exec('reset role')
  await db.exec(await readFile(pixRollback,'utf8'))
  assert.equal(await one("select to_regclass('public.pix_payments') as value"),null)
  assert.equal((await sql('select id from organizations')).length,1)
 })
})
