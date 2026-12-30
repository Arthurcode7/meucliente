import {PGlite} from '@electric-sql/pglite'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile,readdir} from 'node:fs/promises'

test('Administração e ciclo de cobrança isolados',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 const root=new URL('../supabase/',import.meta.url)
 await db.exec(await readFile(new URL('tests/auth-fixture.sql',root),'utf8'))
 await db.exec(`create role service_role bypassrls;
  alter table auth.users add column email text, add column email_confirmed_at timestamptz, add column raw_user_meta_data jsonb;`)
 const migrations=new URL('migrations/',root)
 for(const f of (await readdir(migrations)).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile(new URL(f,migrations),'utf8'))
 const val=async(q,...params)=>Object.values((await db.query(q,params)).rows[0])[0]
 const [admin,owner,other]=(await db.query('select id from auth.users order by id')).rows.map(x=>x.id)
 async function login(uid){
  await db.exec('reset role')
  await val("select set_config('request.jwt.claim.sub',$1,false)",uid||'')
  if(uid){
   await db.exec('set role authenticated')
   assert.equal(await val('select register_session()'),true)
  }
 }
 await val('insert into platform_admins values($1) returning user_id',admin)
 await login(owner)
 const org=await val("select onboard('Oficina QA','Responsável','Outros',null,'[]')")
 const run=(action,payload={})=>val('select admin_action($1,$2,$3)',org,action,JSON.stringify({reason:'QA',...payload}))
 const state=()=>val('select access_state($1)',org)
 const denied=e=>e.code==='42501'
 await t.test('nega usuário comum e anônimo, inclusive na API e tabelas',async()=>{
  assert.equal(await val('select is_super_admin()'),false)
  await assert.rejects(run('release'),denied)
  await assert.rejects(db.exec('select * from admin_audit'),denied)
  await assert.rejects(db.exec('insert into platform_admins values(auth.uid())'),denied)
  await login(other)
  await assert.rejects(state(),denied)
  await db.exec('reset role;set role anon')
  await assert.rejects(run('block'),denied)
 })
 await t.test('cortesia aplica plano e dias juntos, sem criar Pix',async()=>{
  await login(admin)
  for(const plan of ['individual','professional','business']){
   const result=await run('extend',{plan,days:3})
   assert.equal(result.plan,plan)
   assert.equal(result.status,'manual')
  }
  await assert.rejects(run('extend',{plan:'individual',days:0}),/3650/)
  await assert.rejects(run('extend',{plan:'inexistente',days:3}),/inválido/)
  await login()
  assert.equal(await val('select count(*)::int from pix_payments where organization_id=$1',org),0)
  assert.equal(await val("select count(*)::int from admin_audit where organization_id=$1 and action='extend' and (after_state->>'due')::timestamptz=(before_state->>'due')::timestamptz+interval '3 days'",org),2)
 })
 await t.test('liberação, extensão, mudança de plano e notas ficam auditadas',async()=>{
  await login(admin)
  assert.equal((await run('release',{plan:'professional'})).status,'manual')
  assert.equal((await run('plan',{plan:'business'})).plan,'business')
  await run('note',{note:'Somente interno'})
  const start=await run('extend',{days:5})
  assert.equal(start.note,'Somente interno')
  await login()
  assert.equal(await val("select count(*)::int from admin_audit where actor=$1 and action='extend' and (after_state->>'due')::timestamptz=(before_state->>'due')::timestamptz+interval '5 days'",admin),1)
  await login(owner)
  assert.equal((await state()).note,undefined)
  await val("select save_customer($1,null,'Cliente QA',null,null,null,'{}','{}',null)",org)
 })
 await t.test('bloqueio impede CRM, mantém exportação, desbloqueio restaura',async()=>{
  await login(admin)
  assert.equal((await run('block')).status,'blocked')
  await login(owner)
  assert.equal(await val('select count(*)::int from customers'),0)
  assert.equal((await val('select export_customers($1)',org)).customers.length,1)
  await assert.rejects(val("select team_command('list',jsonb_build_object('org',$1::uuid))",org),denied)
  await login(other)
  await assert.rejects(val('select export_customers($1)',org),denied)
  await login()
  for(const action of ['get','list','save','revoke']){
   assert.equal((await val("select quote_command($1,$2,$3,'{}')",action,org,owner)).error,'denied')
  }
  await login(owner)
  await assert.rejects(val("select save_customer($1,null,'Cliente QA',null,null,null,'{}','{}',null)",org))
  await login(admin)
  assert.equal((await run('unblock')).status,'manual')
 })
 await t.test('tolerância, bloqueio, fila aos 30 dias e recuperação por Pix simulado',async()=>{
  await login()
  for(const [days,status,write] of [[2,'grace',true],[3,'blocked',false],[32,'blocked',false],[33,'scheduled',false]]){
   await db.query("update subscriptions set paid_until=now()-$1::int*interval '1 day' where organization_id=$2",[days,org])
   assert.equal((await val('select admin_status($1)',org)).status,status)
   assert.equal(await val('select paid_access($1)',org),write)
  }
  await login(admin)
  await assert.rejects(run('delete',{confirm:'EXCLUIR'}))
  assert.equal((await run('unschedule')).status,'blocked')
  await login()
  const invoice=await val("select reserve_plan_pix($1,$2,'production',gen_random_uuid(),'business','qa@example.test')",org,owner)
  await val("select apply_pix_snapshot($1,'65432','production',1990,'approved',now(),null)",invoice.id)
  assert.equal((await val('select admin_status($1)',org)).status,'paid')
  assert.equal(await val('select paid_access($1)',org),true)
  assert.equal(await val("select count(*)::int from admin_audit where action='pix_approved' and after_state->>'status'='paid'"),1)
 })
 await t.test('exclusão lógica após confirmação é reversível e conserva o cliente',async()=>{
  await login(admin)
  await run('schedule',{days:7})
  await login()
  await db.exec("update admin_controls set delete_at=now()-interval '1 day'")
  await login(admin)
  await assert.rejects(run('delete'))
  assert.equal((await run('delete',{confirm:'EXCLUIR'})).status,'deleted')
  assert.equal((await run('restore')).status,'paid')
  assert.equal((await run('cancel')).status,'cancelled')
  await login()
  assert.equal(await val('select count(*)::int from customers'),1)
 })
})
