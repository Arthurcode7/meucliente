import {PGlite} from '@electric-sql/pglite'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile,readdir} from 'node:fs/promises'
import {plans} from '../src/config/plans.js'

test('Planos e permissões de equipe em PostgreSQL isolado',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 const migrations=new URL('../supabase/migrations/',import.meta.url)
 await db.exec(await readFile(new URL('../supabase/tests/auth-fixture.sql',import.meta.url),'utf8'))
 await db.exec(`
  create role service_role bypassrls;
  alter table auth.users add column email text, add column email_confirmed_at timestamptz, add column raw_user_meta_data jsonb;
  update auth.users set email=left(id::text,1)||'@example.test',email_confirmed_at=now();
 `)
 for(const file of (await readdir(migrations)).filter(f=>f.endsWith('.sql')).sort()){
  await db.exec(await readFile(new URL(file,migrations),'utf8'))
 }
 const sql=async(query,params=[])=>(await db.query(query,params)).rows
 const value=async(query,params)=>Object.values((await sql(query,params))[0])[0]
 const users=(await sql('select id from auth.users order by email')).map(r=>r.id)
 const [owner,other,staff]=users
 async function act(user){
  await db.exec('reset role')
  await value("select set_config('request.jwt.claim.sub',$1,false)",[user||''])
  if(user){
   await db.exec('set role authenticated')
   assert.equal(await value('select register_session()'),true)
  }
 }
 const onboard=()=>value("select onboard('Oficina QA','Responsável','Outros',null,'[]')")
 const team=(action,payload)=>value('select team_command($1,$2)',[action,JSON.stringify(payload)])
 const denied=e=>e.code==='42501'
 const save=org=>value("select save_customer($1,null,'Cliente QA',null,null,null,'{}','{}',null)",[org])
 const rights={quotes:true,links:true,crm:true}
 await t.test('catálogo público coincide com os preços e limites protegidos',async()=>{
  assert.deepEqual(await sql('select * from plan_catalog order by cents'),plans)
  assert.deepEqual(plans.map(p=>[p.cents,p.seats,p.customers,p.links]),[[990,1,300,false],[1490,3,750,false],[1990,5,1500,true]])
 })
 await act(owner)
 const org=await onboard()
 const list=()=>team('list',{org})
 const invite=(email,config={})=>team('invite',{org,email,...config})
 const join=token=>team('join',{token})
 const count=()=>value('select count(*)::int from customers where organization_id=$1',[org])
 const change=(plan,days=30)=>sql("select apply_plan($1,$2,now()+$3::int*interval '1 day')",[org,plan,days])
 async function apply(plan,days){
  await act(null)
  await change(plan,days)
  await act(owner)
 }
 await t.test('contratação inativa não libera escrita nem alteração direta de plano',async()=>{
  assert.equal((await list()).used,1)
  await assert.rejects(change('business'),denied)
  await assert.rejects(sql("update subscriptions set status='active',plan='business'"),denied)
  await assert.rejects(sql('select * from team_invites'),denied)
  await assert.rejects(invite('3@example.test'),/Ative|renove/)
  await assert.rejects(save(org),/Ative|renove/)
 })
 await apply('individual')
 await t.test('Individual reserva a única vaga ao proprietário',async()=>{
  assert.equal((await list()).seats,1)
  await assert.rejects(invite('3@example.test'),/Limite/)
  await save(org)
 })
 await apply('professional')
 await t.test('Profissional limita vagas, reserva convites e impede delegação de links',async()=>{
  assert.equal((await list()).limit,750)
  await assert.rejects(invite('3@example.test',rights),/Empresarial/)
  const initial=await invite('4@example.test')
  await assert.rejects(invite('4@EXAMPLE.TEST'),/convite/)
  const first=(await list()).invites[0]
  await team('revoke',{org,id:first.id})
  await assert.rejects(join(initial.token),/Convite/)
  const expiring=await invite('4@example.test')
  await act(null)
  await sql("update team_invites set expires=now()-interval '1 minute' where organization_id=$1",[org])
  await act(owner)
  await assert.rejects(join(expiring.token),/Convite/)
  assert.equal((await list()).used,1)
  const {token}=await invite('3@example.test')
  assert.match(token,/^[0-9a-f]{64}$/)
  await invite('4@example.test')
  assert.equal((await list()).used,3)
  await assert.rejects(invite('5@example.test'),/Limite/)
  await act(other)
  await onboard()
  await assert.rejects(join(token),/Convite/)
  await assert.rejects(list(),denied)
  assert.equal(await count(),0)
  await act(null)
  await sql('update auth.users set email_confirmed_at=null where id=$1',[staff])
  await act(staff)
  await assert.rejects(join(token),/Convite/)
  await act(null)
  await sql('update auth.users set email_confirmed_at=now() where id=$1',[staff])
  await act(staff)
  assert.equal((await join(token)).org,org)
  await assert.rejects(join(token),/Convite/)
  await assert.rejects(list(),denied)
  await assert.rejects(sql('update organization_members set crm=true'),denied)
  assert.equal(await count(),1)
  await act(owner)
  assert.equal((await list()).used,3)
 })
 const id=(await list()).members.find(m=>m.role==='member').id
 await t.test('acesso de leitura, edição concedida pelo titular e isolamento',async()=>{
  await act(staff)
  await assert.rejects(save(org),denied)
  await assert.rejects(onboard(),denied)
  await assert.rejects(sql("insert into tags(organization_id,name,color) values($1,'QA','#123456')",[org]),denied)
  await assert.rejects(sql("update customers set status='archived' where organization_id=$1",[org]),denied)
  await act(owner)
  await team('edit',{org,id,crm:true})
  await act(staff)
  await save(org)
  await assert.rejects(sql('delete from customers where organization_id=$1',[org]),denied)
  assert.equal(await count(),2)
  await act(other)
  assert.equal(await count(),0)
  await assert.rejects(team('remove',{org,id}),denied)
  await assert.rejects(save(org),denied)
 })
 await apply('business')
 await t.test('Empresarial permite delegar links e reserva até cinco vagas',async()=>{
  assert.equal((await list()).limit,1500)
  await team('edit',{org,id,...rights})
  assert.equal((await list()).members.find(m=>m.id===id).links,true)
  await invite('5@example.test',rights)
  await invite('6@example.test')
  assert.equal((await list()).used,5)
  await assert.rejects(invite('7@example.test'),/Limite/)
 })
 await t.test('mudança de plano exige liberar vagas, preserva dados e revoga permissões',async()=>{
  await act(null)
  await assert.rejects(change('professional'),/vagas/)
  await act(owner)
  for(const entry of (await list()).invites)await team('revoke',{org,id:entry.id})
  await apply('professional')
  assert.equal((await list()).members.find(m=>m.id===id).links,false)
  await apply('professional',-1)
  await act(staff)
  assert.equal(await value('select team_suspended()'),true)
  assert.equal(await count(),0)
  await assert.rejects(save(org),denied)
  await apply('professional')
  await act(staff)
  assert.equal(await count(),2)
  await act(owner)
  await team('remove',{org,id})
  assert.equal((await list()).used,1)
  await act(staff)
  assert.equal(await count(),0)
  await assert.rejects(save(org),denied)
  await apply('individual')
  assert.equal(await count(),2)
  await apply('individual',-1)
  assert.equal(await count(),2)
  await assert.rejects(save(org),/Ative|renove/)
 })
 await t.test('Pix local simulado | valor, repetição, vigência e estorno sem apagar dados',async()=>{
  const reserve=(plan,user=owner)=>value("select reserve_plan_pix($1,$2,'production',gen_random_uuid(),$3,'qa@example.test')",[org,user,plan])
  await assert.rejects(reserve('professional'),denied)
  await act(null)
  await db.exec('set role service_role')
  assert.equal((await reserve('professional',staff)).error,'owner')
  const bill=await reserve('professional')
  assert.equal(bill.amount_cents,1490)
  assert.equal((await reserve('professional')).id,bill.id)
  const notify=(status,sec)=>sql("select apply_pix_snapshot($1,'51234','production',1490,$2,$3,null)",[bill.id,status,'2026-12-01T10:00:0'+sec+'Z'])
  await notify('approved',1)
  const until=()=>value('select paid_until::text from subscriptions where organization_id=$1',[org])
  await db.exec('reset role')
  const end=await until()
  assert.ok(end)
  assert.equal(await value('select paid_access($1)',[org]),true)
  assert.equal((await reserve('business')).error,'period')
  await notify('approved',2)
  assert.equal(await until(),end)
  await notify('refunded',3)
  assert.equal(await value('select paid_access($1)',[org]),false)
  await act(owner)
  assert.equal(await count(),2)
 })
 await t.test('Pix reserva os três valores oficiais e ativa o plano confirmado',async()=>{
  await act(null)
  for(const [plan,cents,providerId] of [['individual',990,'51235'],['professional',1490,'51236'],['business',1990,'51237']]){
   await db.exec('begin')
   try{
    await db.exec('set role service_role')
    const bill=await value("select reserve_plan_pix($1,$2,'production',gen_random_uuid(),$3,'qa@example.test')",[org,owner,plan])
    assert.equal(bill.plan_id,plan)
    assert.equal(bill.amount_cents,cents)
    assert.equal(bill.currency,'BRL')
    await sql("select apply_pix_snapshot($1,$2,'production',$3,'approved',now(),null)",[bill.id,providerId,cents])
    await db.exec('reset role')
    assert.deepEqual(await sql('select plan,status from subscriptions where organization_id=$1',[org]),[{plan,status:'active'}])
   }finally{
    await db.exec('rollback')
   }
  }
 })

 for(const [plan,maxQuotes,maxLinks,maxPhotos] of [['individual',30,10,3],['professional',100,50,5],['business',null,null,5]]){
  await t.test(plan+' | criação, reenvio, limites e privacidade',async()=>{
   await act(null)
   await db.exec('begin')
   try{
    await change(plan)
    await act(owner)
    const usage=()=>value('select quote_usage($1)',[org])
    const status=await usage()
    assert.deepEqual([status.quoteLimit,status.linkLimit,status.photoLimit,status.costs],[maxQuotes,maxLinks,maxPhotos,plan!=='individual'])
    await act(other)
    assert.equal(await usage(),null)
    await act(null)
    const cmd=(action,p)=>value('select quote_command($1,$2,$3,$4)',[action,org,owner,JSON.stringify(p)])
    const id=crypto.randomUUID()
    const costs={labor:350}
    const draft=(id,n=0,revision=0)=>({
     id,revision,files:Array.from({length:n},(_,slot)=>({slot,data:'AQ=='})),
     doc:{client:{name:'QA'},issued:'2026-01-01',valid:'2099-01-01',money:{total:2500},
      photos:Array.from({length:n},(_,slot)=>({slot,digest:String(slot),show:true}))}
    })
    assert.equal((await cmd('save',draft(id,maxPhotos+1))).error,'quota_photos')
    if(plan==='individual')assert.equal((await cmd('save',{...draft(id),costs})).error,'quota_costs')
    const first=draft(id,maxPhotos)
    if(plan!=='individual')first.costs=costs
    assert.equal((await cmd('save',first)).revision,1)
    assert.equal((await cmd('save',first)).revision,1)
    assert.deepEqual((await cmd('get',{id})).costs,first.costs)
    if(plan==='professional'){
     await change('individual')
     const old=await cmd('get',{id})
     assert.equal(old.costs,undefined)
     assert.equal(Object.keys(old.files).length,5)
     const swap=draft(id,5,1)
     swap.doc.photos[4].digest='new'
     assert.equal((await cmd('save',swap)).error,'quota_photos')
     assert.equal((await cmd('save',draft(id,5,1))).revision,2)
     await change(plan)
     assert.deepEqual((await cmd('get',{id})).costs,costs)
    }
    let revision=(await cmd('get',{id})).revision
    assert.equal((await cmd('issue',{id,revision})).state,'pending')
    revision++
    const share=()=>cmd('share',{id,revision,hash:crypto.randomUUID()})
    const times=maxLinks??51
    for(let i=0;i<times;i++){
     assert.equal((await share()).revision,revision+1)
     revision++
    }
    if(maxLinks)assert.equal((await share()).error,'quota_links')
    for(let i=0;i<2;i++)assert.equal((await cmd('get',{id})).revision,revision)
    const total=maxQuotes??101
    let last
    for(let i=1;i<total;i++){
     last=crypto.randomUUID()
     assert.equal((await cmd('save',draft(last))).revision,1)
    }
    if(maxQuotes)assert.equal((await cmd('save',draft(crypto.randomUUID()))).error,'quota_quotes')
    assert.equal((await cmd('save',draft(last,0,1))).revision,2)
    assert.equal((await cmd('save',{...draft(crypto.randomUUID()),source:id})).version,2)
    await act(owner)
    assert.deepEqual([(await usage()).quotes,(await usage()).links],[total,times])
    await act(null)
    await sql("update quotes set created_at=date_trunc('month',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' - interval '1 second' where id=$1",[last])
    await act(owner)
    assert.equal((await usage()).quotes,total-1)
   }finally{
    await db.exec('rollback')
   }
  })
 }
})
