import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'

test('Sessões | duas por conta, revogação persistente, RLS e troca de aparelho',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 const read=file=>readFile(new URL('../supabase/'+file,import.meta.url),'utf8')
 await db.exec(await read('tests/auth-fixture.sql'))
 await db.exec('create role service_role bypassrls')
 await db.exec(await read('migrations/20261207000100_initial.sql'))
 const query=async (q,p=[])=>(await db.query(q,p)).rows
 const value=async (q,p=[])=>Object.values((await query(q,p))[0])[0]
 const [a,b]=await query('select id from auth.users order by id')
 const older=crypto.randomUUID(),middle=crypto.randomUUID(),recent=crypto.randomUUID()
 await query("insert into auth.sessions(id,user_id,created_at) values ($1,$3,now()-interval '1 day'),($2,$3,now()-interval '1 hour')",[older,middle,a.id])
 await query("insert into profiles(id,name) values($1,'Usuário QA')",[a.id])
 await db.exec(await read('migrations/20261230000000_sessions.sql'))
 async function login(user,session){
  await db.exec('reset role')
  await query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[user,JSON.stringify({session_id:session})])
  await db.exec('set role authenticated')
 }
 const denied=error=>error.code==='42501'
 await login(a.id,older)
 assert.equal(await value('select register_session()'),false)
 assert.equal(await value('select count(*)::int from profiles'),0)
 await login(a.id,middle)
 assert.equal(await value('select session_allowed()'),true)
 assert.equal(await value('select count(*)::int from profiles'),1)
 assert.equal((await value('select account_devices()')).length,2)
 await assert.rejects(query('select account_devices($1)',[b.id]),denied)
 await assert.rejects(query('select * from account_sessions'),denied)
 await db.exec('reset role')
 await query('insert into auth.sessions(id,user_id) values ($1,$2)',[recent,a.id])
 await login(a.id,recent)
 assert.equal(await value('select session_allowed()'),false)
 assert.equal(await value('select register_session()'),true)
 assert.equal((await value('select account_devices()')).length,2)
 await login(a.id,middle)
 assert.equal(await value('select register_session()'),false)
 await login(a.id,recent)
 assert.equal((await value('select account_devices($1)',[a.id])).length,1)
 await login(a.id,a.id)
 assert.equal(await value('select register_session()'),false)
 await assert.rejects(query('select account_devices()'),denied)
 await login(b.id,recent)
 assert.equal(await value('select register_session()'),false)
 await login(b.id,null)
 assert.equal(await value('select session_allowed()'),false)
 await login(b.id,b.id)
 assert.equal(await value('select session_allowed()'),true)
 await db.exec('reset role')
 await query('delete from auth.sessions where id=$1',[recent])
 await login(a.id,recent)
 assert.equal(await value('select session_allowed()'),false)
})
