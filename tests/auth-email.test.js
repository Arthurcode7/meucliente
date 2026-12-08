import test from 'node:test'
import assert from 'node:assert/strict'
import { Webhook } from 'standardwebhooks'
import { createAuthEmailHandler } from '../api/auth-email.js'

const secret = 'whsec_' + Buffer.alloc(32, 42).toString('base64')
const verifier = new Webhook(secret)
const env = {
  SUPABASE_SEND_EMAIL_HOOK_SECRET: 'v1,' + secret,
  RESEND_API_KEY: 'test-only',
  RESEND_TEST_RECIPIENT: 'titular@example.test',
  AUTH_EMAIL_APP_ORIGIN: 'https://meucliente.example.test',
  VITE_SUPABASE_URL: 'https://tenant.supabase.co'
}
const signup = {
  user: { email: env.RESEND_TEST_RECIPIENT },
  email_data: { email_action_type: 'signup', token_hash: 'a'.repeat(64), redirect_to: 'https://other.example.test' }
}
function request(event, id = 'msg_1', tampered = false) {
  const timestamp = new Date()
  const body = JSON.stringify(event)
  const signature = verifier.sign(id, timestamp, body)
  return new Request('https://meucliente.example.test/api/auth-email', {
    method: 'POST',
    headers: {
      'webhook-id': id,
      'webhook-timestamp': String(Math.floor(timestamp.getTime() / 1000)),
      'webhook-signature': signature
    },
    body: tampered ? body.replace('titular', 'outra') : body
  })
}
const accepted = { data: { id: 'test-email-id' }, error: null }

test('rejeita assinatura alterada, método incorreto e destinatário fora do teste', async () => {
  const handle = createAuthEmailHandler(env, { send: () => assert.fail('Não deveria enviar') })
  assert.equal((await handle(request(signup, 'msg_1', true))).status, 401)
  assert.equal((await handle(new Request('https://meucliente.example.test/api/auth-email'))).status, 405)
  assert.equal((await handle(request({ ...signup, user: { email: 'outra@example.test' } }))).status, 403)
})

test('gera link Supabase para confirmação e mantém a mesma chave em reprocessamentos', async () => {
  const keys = []
  let expectedToken = signup.email_data.token_hash
  const handle = createAuthEmailHandler(env, { async send(message, options) {
    keys.push(options.idempotencyKey)
    assert.match(message.subject, /Boas-vindas/)
    assert.equal(message.from, 'Arthur <onboarding@resend.dev>')
    const link = new URL(message.text.split('\n\n')[2])
    assert.equal(link.origin + link.pathname, env.VITE_SUPABASE_URL + '/auth/v1/verify')
    assert.equal(link.searchParams.get('redirect_to'), env.AUTH_EMAIL_APP_ORIGIN + '/confirmar')
    assert.equal(link.searchParams.get('type'), 'signup')
    assert.equal(link.searchParams.get('token'), expectedToken)
    return accepted
  } })
  assert.equal((await handle(request(signup))).status, 200)
  assert.equal((await handle(request(signup, 'msg_2'))).status, 200)
  expectedToken = 'b'.repeat(64)
  const resend = { ...signup, email_data: { ...signup.email_data, token_hash: expectedToken } }
  assert.equal((await handle(request(resend, 'msg_3'))).status, 200)
  assert.equal(keys.length, 3)
  assert.equal(keys[0], keys[1])
  assert.notEqual(keys[1], keys[2])
})

test('recuperação usa template publicado e repete uma falha transitória com a mesma chave', async () => {
  const keys = []
  const handle = createAuthEmailHandler({ ...env, RESEND_RECOVERY_TEMPLATE_ID: 'recuperar' }, {
    async send(message, options) {
      keys.push(options.idempotencyKey)
      assert.equal(message.template.id, 'recuperar')
      assert.equal(message.html, undefined)
      const link = new URL(message.template.variables.ACTION_URL)
      assert.equal(link.searchParams.get('type'), 'recovery')
      assert.equal(link.searchParams.get('redirect_to'), env.AUTH_EMAIL_APP_ORIGIN + '/redefinir')
      return keys.length === 1 ? { error: { statusCode: 502 } } : accepted
    }
  }, async () => {})
  const result = await handle(request({ ...signup, email_data: { ...signup.email_data, email_action_type: 'recovery' } }))
  assert.equal(result.status, 200)
  assert.equal(keys.length, 2)
  assert.equal(keys[0], keys[1])
})

test('encobre erro do provedor e respeita espera maior que o orçamento da função', async () => {
  let attempts = 0
  const handle = createAuthEmailHandler(env, { async send() {
    attempts++
    return { error: { statusCode: 429, message: 'dados privados' }, headers: { 'retry-after': '5' } }
  } }, async () => assert.fail('A espera excede o orçamento'))
  const result = await handle(request(signup))
  assert.equal(result.status, 503)
  assert.equal(attempts, 1)
  assert.doesNotMatch(await result.text(), /dados privados/)
})
