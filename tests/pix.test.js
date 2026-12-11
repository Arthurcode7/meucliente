import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { test } from 'node:test'
import { mercadoPago, paymentSnapshot, signedDelivery } from '../server/mercadopago.js'
import { pixHandler } from '../server/pix-handlers.js'

const id = '10000000-0000-4000-8000-000000000001'
const payment = {
  id: 12345, status: 'pending', payment_method_id: 'pix', currency_id: 'BRL',
  live_mode: false, transaction_amount: 5.9, date_last_updated: '2026-12-10T10:00:01Z',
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

test('cliente envia Pix de R$ 5,90 e repete uma falha transitória com a mesma chave', async () => {
  const calls = []
  const client = mercadoPago('credencial-ficticia', async (url, options) => {
    calls.push({ url, options })
    return calls.length === 1 ? new Response(null, { status: 503 }) : Response.json(payment)
  })
  const row = { id, amount_cents: 590, payer_email: 'teste@example.invalid', expires_at: '2026-12-11T10:00:01Z' }
  assert.deepEqual(await client.create(row), payment)
  assert.equal(calls.length, 2)
  for (const { url, options } of calls) {
    assert.equal(url, 'https://api.mercadopago.com/v1/payments')
    assert.equal(options.headers['X-Idempotency-Key'], id)
    assert.equal(options.method, 'POST')
    const payload = JSON.parse(options.body)
    assert.equal(payload.payment_method_id, 'pix')
    assert.equal(payload.transaction_amount, 5.9)
    assert.equal(payload.external_reference, id)
    assert.equal(options.redirect, 'error')
  }
  assert.equal(calls[0].options.body, calls[1].options.body)
  await client.get('12345')
  assert.equal(calls[2].url, 'https://api.mercadopago.com/v1/payments/12345')
})

test('reconciliação recusa outro meio, moeda, ambiente e fração de centavo', () => {
  assert.deepEqual(paymentSnapshot(payment, 'sandbox'), {
    id: '12345', cents: 590, status: 'pending', updatedAt: '2026-12-10T10:00:01.000Z'
  })
  for (const patch of [
    { payment_method_id: 'visa' }, { currency_id: 'USD' }, { live_mode: true },
    { date_last_updated: 'inválida' }, { transaction_amount: 5.901 }
  ]) {
    assert.throws(() => paymentSnapshot({ ...payment, ...patch }, 'sandbox'))
  }
})
