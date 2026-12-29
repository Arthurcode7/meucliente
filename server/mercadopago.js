import { plans } from '../src/config/plans.js'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { setTimeout as pause } from 'node:timers/promises'

export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const paymentId = /^\d{1,20}$/
const baseUrl = 'https://api.mercadopago.com/v1/payments'

export class ProviderError extends Error {
  constructor(status) {
    super('Falha no Mercado Pago')
    this.status = status
  }
}

export function mercadoPago(token, fetcher = fetch) {
  async function request(path = '', body, idempotencyKey) {
    const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' }
    if (body) {
      headers['Content-Type'] = 'application/json'
      headers['X-Idempotency-Key'] = idempotencyKey
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      let status = 0
      let retryAfter
      try {
        const response = await fetcher(baseUrl + path, {
          method: body ? 'POST' : 'GET',
          headers,
          body: body && JSON.stringify(body),
          redirect: 'error',
          signal: AbortSignal.timeout(3500)
        })
        if (response.ok) return await response.json()
        status = response.status
        retryAfter = response.headers.get('Retry-After')
        await response.body?.cancel()
      } catch {
        // Uma falha de rede pode acontecer depois que o provedor recebeu a cobrança.
      }
      const transient = status === 0 || status === 429 || status >= 500
      if (attempt === 1 || !transient || (retryAfter && retryAfter !== '0')) {
        throw new ProviderError(status)
      }
      await pause(200)
    }
  }

  return {
    create(row) {
      return request('', {
        payment_method_id: 'pix',
        transaction_amount: row.amount_cents / 100,
        description: 'MeuCliente · ' + (plans.find(p => p.id === row.plan_id)?.name || 'Mensalidade'),
        metadata: { mc_plan: row.plan_id },
        external_reference: row.id,
        payer: { email: row.payer_email },
        date_of_expiration: new Date(row.expires_at).toISOString()
      }, row.id)
    },
    get(id) {
      if (!paymentId.test(id)) throw new ProviderError(0)
      return request('/' + id)
    }
  }
}

export function signedDelivery(request, secret, now = Date.now()) {
  const ids = new URL(request.url).searchParams.getAll('data.id')
  const id = ids[0]
  const requestId = request.headers.get('x-request-id') ?? ''
  const signature = request.headers.get('x-signature') ?? ''
  if (ids.length !== 1 || !paymentId.test(id) || !/^[\w-]{1,128}$/.test(requestId)) return null
  const parts = signature.split(',').map(part => part.trim().split('='))
  const timestamps = parts.filter(([key]) => key === 'ts')
  const hashes = parts.filter(([key]) => key === 'v1')
  const ts = timestamps[0]?.[1] ?? ''
  const hash = hashes[0]?.[1] ?? ''
  if (timestamps.length !== 1 || hashes.length !== 1 || !/^(\d{10}|\d{13})$/.test(ts)
      || !/^[0-9a-f]{64}$/i.test(hash)) return null
  const timestamp = Number(ts) * (ts.length === 10 ? 1000 : 1)
  if (Math.abs(now - timestamp) > 5 * 60_000) return null
  const manifest = `id:${id};request-id:${requestId};ts:${ts};`
  const expected = createHmac('sha256', secret).update(manifest).digest()
  if (!timingSafeEqual(expected, Buffer.from(hash, 'hex'))) return null
  return { id, eventKey: createHash('sha256').update(manifest).digest('hex') }
}

export function paymentSnapshot(payment, mode) {
  const id = String(payment?.id ?? '')
  const updated = Date.parse(payment?.date_last_updated)
  const cents = Math.round(payment?.transaction_amount * 100)
  if (!paymentId.test(id) || (typeof payment.id === 'number' && !Number.isSafeInteger(payment.id))
      || !Number.isFinite(updated) || !/^[a-z_]{1,40}$/.test(payment.status ?? '')
      || payment.payment_method_id !== 'pix' || payment.currency_id !== 'BRL'
      || payment.live_mode !== (mode === 'production') || !Number.isSafeInteger(cents)
      || cents <= 0 || Math.abs(payment.transaction_amount * 100 - cents) > 0.000001) {
    throw new ProviderError(0)
  }
  return { id, cents, ...(payment.metadata?.mc_plan ? {plan: payment.metadata.mc_plan} : {}), status: payment.status, updatedAt: new Date(updated).toISOString() }
}
