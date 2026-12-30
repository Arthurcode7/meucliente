import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { test } from 'node:test'
import { mercadoPago, paymentSnapshot, signedDelivery } from '../server/mercadopago.js'
import { pixHandler } from '../server/pix-handlers.js'

const id = '10000000-0000-4000-8000-000000000001'
const payment = {
  id: 12345, status: 'pending', payment_method_id: 'pix', currency_id: 'BRL',
  live_mode: false, transaction_amount: 9.9, date_last_updated: '2026-12-10T10:00:01Z',
  external_reference: id
}

test('Pix retorna erro controlado sem configuração', async () => {
  for (const [action, method] of [['create', 'POST'], ['status', 'GET'], ['webhook', 'POST']]) {
    const handler = pixHandler(action, { MERCADO_PAGO_MODE: 'sandbox' }, {})
    const response = await handler(new Request('https://example.invalid', { method }))
    assert.equal(response.status, 503)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.deepEqual(await response.json(), { error: 'Os pagamentos via Pix estão indisponíveis.' })
  }
})

test('webhook autentica o ID da URL e rejeita repetição fora da janela', () => {
  const ts = '1796896800'
  const now = Number(ts) * 1000
  const secret = 'segredo-local-ficticio'
  const hash = createHmac('sha256', secret).update(`id:12345;request-id:request-1;ts:${ts};`).digest('hex')
  const request = (query, value = hash) => new Request('https://example.invalid/?' + query, {
    headers: { 'x-request-id': 'request-1', 'x-signature': `ts=${ts},v1=${value}` }
  })
  const valid = request('data.id=12345')
  const delivery = signedDelivery(valid, secret, now)
  assert.equal(delivery.id, '12345')
  assert.equal(signedDelivery(valid, secret, now + 1000).eventKey, delivery.eventKey)
  assert.equal(signedDelivery(valid, secret, now + 301000), null)
  assert.equal(signedDelivery(request('data.id=99999'), secret, now), null)
  assert.equal(signedDelivery(request('data.id=12345&data.id=99999'), secret, now), null)
  assert.equal(signedDelivery(request('data.id=12345', 'a'.repeat(64)), secret, now), null)
})

test('cliente envia Pix de R$ 9,90 e repete uma falha transitória com a mesma chave', async () => {
  const calls = []
  const client = mercadoPago('credencial-ficticia', async (url, options) => {
    calls.push({ url, options })
    return calls.length === 1 ? new Response(null, { status: 503 }) : Response.json(payment)
  })
  const row = { id, amount_cents: 990, payer_email: 'teste@example.invalid', expires_at: '2026-12-11T10:00:01Z' }
  assert.deepEqual(await client.create(row), payment)
  assert.equal(calls.length, 2)
  for (const { url, options } of calls) {
    assert.equal(url, 'https://api.mercadopago.com/v1/payments')
    assert.equal(options.headers['X-Idempotency-Key'], id)
    assert.equal(options.method, 'POST')
    const payload = JSON.parse(options.body)
    assert.equal(payload.payment_method_id, 'pix')
    assert.equal(payload.transaction_amount, 9.9)
    assert.equal(payload.external_reference, id)
    assert.equal(options.redirect, 'error')
  }
  assert.equal(calls[0].options.body, calls[1].options.body)
  await client.get('12345')
  assert.equal(calls[2].url, 'https://api.mercadopago.com/v1/payments/12345')
})

test('reconciliação recusa outro meio, moeda, ambiente e fração de centavo', () => {
  assert.deepEqual(paymentSnapshot(payment, 'sandbox'), {
    id: '12345', cents: 990, status: 'pending', updatedAt: '2026-12-10T10:00:01.000Z'
  })
  for (const patch of [
    { payment_method_id: 'visa' }, { currency_id: 'USD' }, { live_mode: true },
    { date_last_updated: 'inválida' }, { transaction_amount: 9.901 }
  ]) {
    assert.throws(() => paymentSnapshot({ ...payment, ...patch }, 'sandbox'))
  }
})

test('checkout vincula a sessão, a oferta e o valor do catálogo ao Pix', async () => {
  const env = {
    VITE_SUPABASE_URL: 'http://127.0.0.1:54321', VITE_SUPABASE_PUBLISHABLE_KEY: 'publica-local',
    SUPABASE_SERVICE_ROLE_KEY: 'admin-local', MERCADO_PAGO_MODE: 'sandbox',
    MERCADO_PAGO_ACCESS_TOKEN: 'TEST-local', MERCADO_PAGO_WEBHOOK_SECRET: 'local'
  }
  let owner = true, session = true, reason, issued = 0, applied = 0
  const row = {
    organization_id: id, id, mode: 'sandbox', amount_cents: 1490, plan_id: 'professional',
    created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 1800000).toISOString(), currency: 'BRL'
  }
  const token = 'usuario-local'
  const admin = {
    from(table) {
      return {
        select() { return this },
        eq() { return this },
        maybeSingle: () => ({data: owner ? {id} : null}),
        single: () => {
          assert.equal(table, 'pix_payments')
          return {data: {status: 'pending'}}
        }
      }
    },
    rpc(name, body) {
      if (name === 'reserve_plan_pix') {
        assert.equal(body.p_plan, row.plan_id)
        assert.equal(body.p_user, id)
        return {data: reason ? {error: reason} : row}
      }
      assert.equal(name, 'apply_pix_snapshot')
      assert.equal(body.p_amount_cents, 1490)
      applied++
      return {data: null}
    }
  }
  const handler = pixHandler('create', env, {
    supabase(url, key, jwt) {
      if (key === env.SUPABASE_SERVICE_ROLE_KEY) return admin
      assert.equal(jwt, token)
      return {
        auth: {getUser: () => ({data: {user: {id,email_confirmed_at: '2026-12-01',email: 'qa@example.invalid'}}})},
        rpc(name) { assert.equal(name, 'session_allowed'); return {data: session} }
      }
    },
    mercadoPago: () => ({
      create: async data => {
        issued++
        assert.equal(data.amount_cents,1490)
        return {...payment, transaction_amount: 14.9, metadata: {mc_plan: 'professional'},
          point_of_interaction: {transaction_data: {qr_code: 'pix-local',qr_code_base64: 'abc'}}}
      }
    })
  })
  const post = body => handler(new Request('https://example.invalid/pagamentos/pix', {
    method: 'POST', body: JSON.stringify(body),
    headers: {authorization: 'Bearer '+token, 'idempotency-key': id, 'content-type': 'application/json'}
  }))
  const body = {plan:'professional'}
  assert.equal((await post({...body,amount: 1})).status,400)
  assert.equal((await post({plan:'outra'})).status,400)
  session=false
  assert.equal((await post(body)).status,401)
  owner=false;session=true
  assert.equal((await post(body)).status,403)
  owner=true
  for (reason of ['seats','period','pending','key','legacy']) assert.equal((await post(body)).status,409)
  reason='rate'
  assert.equal((await post(body)).status,429)
  assert.equal(issued,0)
  reason=null
  const response=await post(body)
  assert.equal(response.status,200)
  const result=await response.json()
  assert.equal(result.pix.copyPaste,'pix-local')
  assert.equal(result.amountCents,1490)
  assert.equal(result.plan,'professional')
  assert.equal(result.mode,'sandbox')
  assert.equal(applied,1)
})

test('a produção recusa credenciais de sandbox mesmo com modo de teste', async () => {
  const handler=pixHandler('create',{
    VERCEL_ENV:'production', MERCADO_PAGO_MODE:'sandbox', MERCADO_PAGO_ACCESS_TOKEN:'TEST-local',
    VITE_SUPABASE_URL:'http://127.0.0.1', VITE_SUPABASE_PUBLISHABLE_KEY:'publica-local',
    SUPABASE_SERVICE_ROLE_KEY:'admin-local', MERCADO_PAGO_WEBHOOK_SECRET:'local'
  },{})
  assert.equal((await handler(new Request('https://example.invalid',{method:'POST'}))).status,503)
})

test('Pix em PostgreSQL descartável: isolamento, renovação, conciliação e estorno', async t=>{
  const {PGlite}=await import('@electric-sql/pglite')
  const {readFile,readdir}=await import('node:fs/promises')
  const db=new PGlite()
  t.after(()=>db.close())
  await db.exec(await readFile(new URL('../supabase/tests/auth-fixture.sql',import.meta.url),'utf8'))
  await db.exec('create role service_role bypassrls; alter table auth.users add column email text')
  const dir=new URL('../supabase/migrations/',import.meta.url)
  for(const file of (await readdir(dir)).filter(f=>f.endsWith('.sql')).sort()){
    await db.exec(await readFile(new URL(file,dir),'utf8'))
  }
  const scalar=async (query,values=[])=>(await db.query(query,values)).rows[0]?.result
  await scalar("select set_config('request.jwt.claim.sub',$1,false)",[id])
  const org=await scalar("select onboard('Empresa Pix','QA','Outros',null,'[]') result")
  const reserve=(mode,plan='professional',key=crypto.randomUUID(),user=id)=>scalar(
    "select reserve_plan_pix($1,$2,$3,$4,$5,'qa@example.invalid') result",[org,user,mode,key,plan])
  const reconcile=(row,pid,status,offset=0)=>scalar(
    "select apply_pix_snapshot($1,$2,$3,$4,$5,now()+$6*interval '1 hour',null)",
    [row.id,pid,row.mode,row.amount_cents,status,offset])
  const check=async()=>{
    await db.exec('reset role')
    const state=await scalar("select jsonb_build_array(plan,status,customer_limit,paid_until) result from subscriptions where organization_id=$1",[org])
    await db.exec('set role service_role')
    return state
  }
  await db.exec('set role authenticated')
  await assert.rejects(reserve('production'),e=>e.code==='42501')
  await db.exec('set role service_role')
  assert.equal((await reserve('production','individual',id,crypto.randomUUID())).error,'owner')
  const sandbox=await reserve('sandbox')
  await reconcile(sandbox,'1001','approved')
  assert.deepEqual(await check(),['individual','inactive',300,null])
  const invoice=await reserve('production','professional',id)
  assert.equal(invoice.amount_cents,1490)
  assert.equal((await reserve('production')).id,invoice.id)
  assert.equal((await reserve('production','business',id)).error,'key')
  assert.equal((await reserve('production','business')).error,'pending')
  await assert.rejects(reconcile({...invoice,amount_cents:990},'1002','approved'),/divergente/)
  await reconcile(invoice,'1002','pending')
  assert.equal((await check())[1],'inactive')
  await reconcile(invoice,'1002','approved',1)
  const active=await check()
  assert.deepEqual(active.slice(0,3),['professional','active',750])
  assert.ok(Date.parse(active[3])>Date.now()+27*86400000)
  await reconcile(invoice,'1002','approved',2)
  assert.deepEqual(await check(),active)
  assert.equal((await reserve('production','business')).error,'period')
  const renewal=await reserve('production')
  await reconcile(renewal,'1003','approved',1)
  assert.ok(Date.parse((await check())[3])>Date.parse(active[3])+27*86400000)
  await reconcile(renewal,'1003','refunded',2)
  assert.deepEqual(await check(),active)
  await reconcile(invoice,'1002','charged_back',3)
  assert.deepEqual(await check(),['professional','inactive',750,null])
  await reconcile(invoice,'1002','approved',4)
  assert.equal((await check())[1],'inactive')
})
