import { createClient } from '@supabase/supabase-js'
import { plans } from '../src/config/plans.js'
import { mercadoPago, paymentSnapshot, ProviderError, signedDelivery, uuid } from './mercadopago.js'

const json = (status, body, headers = {}) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store', ...headers }
})
const error = (status, message, headers) => json(status, { error: message }, headers)

function config(env) {
  const { MERCADO_PAGO_MODE: mode, MERCADO_PAGO_ACCESS_TOKEN: token } = env
  const url = env.VITE_SUPABASE_URL
  const publicKey = env.VITE_SUPABASE_PUBLISHABLE_KEY
  const adminKey = env.SUPABASE_SERVICE_ROLE_KEY
  const secret = env.MERCADO_PAGO_WEBHOOK_SECRET
  if (!url || !publicKey || !adminKey || !secret || !token) return null
  const deployment = env.MEUCLIENTE_ENV ?? env.VERCEL_ENV
  if (mode === 'sandbox' && deployment !== 'production' && token.startsWith('TEST-')) {
    return { url, publicKey, adminKey, secret, token, mode }
  }
  if (mode === 'production' && deployment === 'production' && token.startsWith('APP_USR-')) {
    return { url, publicKey, adminKey, secret, token, mode }
  }
  return null
}

function supabase(url, key, jwt) {
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: jwt ? { Authorization: 'Bearer ' + jwt } : {}, fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(4000) }) }
  })
}

async function data(query) {
  const result = await query
  if (result.error) throw new Error('Falha de persistência Pix')
  return result.data
}

function publicPayment(row, status) {
  return {
    id: row.id, plan: row.plan_id, mode: row.mode, status, amountCents: row.amount_cents, currency: row.currency,
    createdAt: row.created_at, expiresAt: row.expires_at
  }
}

async function applySnapshot(db, row, snapshot, mode, eventKey = null) {
  if (row && (row.mode !== mode || row.amount_cents !== snapshot.cents
      || (row.provider_id && row.provider_id !== snapshot.id)
      || (row.plan_id && row.plan_id !== snapshot.plan))) throw new ProviderError(0)
  await data(db.rpc('apply_pix_snapshot', {
    p_id: row?.id ?? null, p_provider_id: snapshot.id, p_mode: mode, p_amount_cents: snapshot.cents,
    p_status: snapshot.status, p_provider_updated_at: snapshot.updatedAt, p_event_key: eventKey
  }))
}

async function createPayment(request, db, provider, mode, organizationId, user) {
  const key = request.headers.get('idempotency-key') ?? ''
  if (!uuid.test(key)) return error(400, 'Informe uma chave de idempotência UUID.')
  if (!user.email_confirmed_at || !user.email || user.email.length > 254) {
    return error(403, 'Confirme seu e-mail antes de gerar uma cobrança.')
  }
  const body = await request.json().catch(() => null)
  const plan = plans.find(p => p.id === body?.plan)
  if (!plan || Object.keys(body).length !== 1) return error(400, 'Informe somente o plano desejado.')
  const row = await data(db.rpc('reserve_plan_pix', {
    p_org: organizationId, p_user: user.id, p_key: key, p_mode: mode, p_plan: plan.id, p_email: user.email
  }))
  if (row.error) {
    if (row.error === 'owner') return error(403, 'Apenas o proprietário pode contratar.')
    if (row.error === 'rate') return error(429, 'Aguarde antes de gerar outro Pix.', { 'Retry-After': '3600' })
    const messages = {
      pending: 'Já existe um Pix de outro plano. Aguarde o vencimento antes de gerar outro.',
      key: 'Esta chave já foi usada para outro plano.',
      legacy: 'Seu contrato atual precisa ser revisado pelo suporte antes da troca.',
      period: 'Aguarde o fim da mensalidade atual para contratar um plano diferente.',
      seats: 'Escolha quem ficará na equipe e revogue os convites excedentes antes da troca.'
    }
    return error(409, messages[row.error] || 'Confira as condições do plano antes de contratar.')
  }
  if (row.plan_id !== plan.id || row.amount_cents !== plan.cents || row.organization_id !== organizationId
      || row.mode !== mode || row.currency !== 'BRL') throw new ProviderError(0)
  if (!row.provider_id && Date.now() >= Date.parse(row.expires_at)) {
    return error(409, 'Esta cobrança expirou. Gere outro Pix.')
  }
  const payment = await (row.provider_id ? provider.get(row.provider_id) : provider.create(row))
  const snapshot = paymentSnapshot(payment, mode)
  if (payment.external_reference !== row.id) throw new ProviderError(0)
  await applySnapshot(db, row, snapshot, mode)
  const current = await data(db.from('pix_payments').select('status').eq('id', row.id).single())
  const transaction = payment.point_of_interaction?.transaction_data
  const payload = publicPayment(row, current.status)
  if (['pending', 'in_process'].includes(current.status) && Date.now() < Date.parse(row.expires_at)) {
    if (typeof transaction?.qr_code !== 'string' || !transaction.qr_code
        || typeof transaction.qr_code_base64 !== 'string' || !transaction.qr_code_base64) {
      throw new ProviderError(0)
    }
    payload.pix = { copyPaste: transaction.qr_code, qrCodeBase64: transaction.qr_code_base64 }
  }
  return json(200, payload)
}

async function getPayment(request, db, provider, mode, organizationId) {
  const url = new URL(request.url)
  const id = /^\/pagamentos\/([^/]+)$/.exec(url.pathname)?.[1] ?? url.searchParams.get('paymentId') ?? ''
  if (!uuid.test(id)) return error(400, 'Identificador de pagamento inválido.')
  const owned = () => db.from('pix_payments').select('*').eq('id', id)
    .eq('organization_id', organizationId).eq('mode', mode).maybeSingle()
  const row = await data(owned())
  if (!row) return error(404, 'Pagamento não encontrado.')
  if (!row.provider_id) return json(200, publicPayment(row, row.status))
  const payment = await provider.get(row.provider_id)
  const snapshot = paymentSnapshot(payment, mode)
  if (payment.external_reference !== row.id) throw new ProviderError(0)
  await applySnapshot(db, row, snapshot, mode)
  const current = await data(owned())
  return current ? json(200, publicPayment(current, current.status)) : error(404, 'Pagamento não encontrado.')
}

async function webhook(request, db, provider, mode, secret) {
  if (new URL(request.url).protocol !== 'https:') {
    console.warn('Webhook Pix recusado: HTTPS obrigatório')
    return error(400, 'Use HTTPS.')
  }
  const delivery = signedDelivery(request, secret)
  if (!delivery) {
    console.warn('Webhook Pix recusado: assinatura inválida ou expirada')
    return error(401, 'Assinatura inválida ou expirada.')
  }
  const { eventKey, id } = delivery
  console.info('Webhook Pix recebido', { event: eventKey })
  await data(db.from('pix_webhook_events').upsert({
    event_key: eventKey, provider_id: id, payload: { data: { id } }
  }, { onConflict: 'event_key', ignoreDuplicates: true }))
  const audit = await data(db.from('pix_webhook_events').select('processed_at').eq('event_key', eventKey).single())
  if (audit.processed_at) return json(200, { received: true })

  // O corpo da notificação não é assinado. A consulta autenticada fornece o estado oficial.
  const payment = await provider.get(id)
  if (String(payment.id) !== id) throw new ProviderError(0)
  const reference = payment.external_reference ?? ''
  const row = uuid.test(reference)
    ? await data(db.from('pix_payments').select('*').eq('id', reference).maybeSingle())
    : null
  const snapshot = row ? paymentSnapshot(payment, mode) : { id, cents: null, status: null, updatedAt: null }
  await applySnapshot(db, row, snapshot, mode, eventKey)
  return json(200, { received: true })
}

export function pixHandler(action, env = process.env, dependencies = { supabase, mercadoPago }) {
  return async request => {
    const method = action === 'status' ? 'GET' : 'POST'
    if (request.method !== method) return error(405, 'Método inválido.', { Allow: method })
    const settings = config(env)
    if (!settings) return error(503, 'Os pagamentos via Pix estão indisponíveis.')
    try {
      const db = dependencies.supabase(settings.url, settings.adminKey)
      const provider = dependencies.mercadoPago(settings.token)
      if (action === 'webhook') return await webhook(request, db, provider, settings.mode, settings.secret)

      const token = /^Bearer ([\w.-]+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
      if (!token) return error(401, 'Entre na sua conta para continuar.')
      const auth = dependencies.supabase(settings.url, settings.publicKey, token)
      const { data: identity, error: authError } = await auth.auth.getUser(token)
      if (authError?.status >= 500 || authError?.name === 'AuthRetryableFetchError') {
        throw new Error('Falha de autenticação no serviço Pix')
      }
      if (!identity?.user) return error(401, 'Entre na sua conta para continuar.')
      if (await data(auth.rpc('session_allowed')) !== true) return error(401, 'Sessão encerrada. Entre novamente.')
      const organization = await data(db.from('organizations').select('id')
        .eq('owner_id', identity.user.id).maybeSingle())
      if (!organization) return error(403, 'O Pix está disponível para o responsável por uma empresa cadastrada.')
      if (action === 'create') {
        return await createPayment(request, db, provider, settings.mode, organization.id, identity.user)
      }
      return await getPayment(request, db, provider, settings.mode, organization.id)
    } catch (failure) {
      console.error('Falha no fluxo Pix', { action, upstreamStatus: failure instanceof ProviderError ? failure.status : null })
      return error(503, 'Não foi possível concluir a operação Pix. Tente novamente em instantes.')
    }
  }
}
