import { createHash } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { Resend } from 'resend'
import { Webhook } from 'standardwebhooks'

const messages = {
  signup: {
    path: '/confirmar',
    subject: 'Boas-vindas ao MeuCliente! Confirme seu e-mail',
    heading: 'Boas-vindas ao MeuCliente',
    body: 'Confirme seu e-mail para ativar sua conta e começar a organizar seus clientes e atendimentos.',
    button: 'Confirmar meu e-mail',
    templateKey: 'RESEND_SIGNUP_TEMPLATE_ID'
  },
  recovery: {
    path: '/redefinir',
    subject: 'Redefina sua senha do MeuCliente',
    heading: 'Redefinição de senha',
    body: 'Recebemos um pedido para redefinir sua senha. Use o botão abaixo para escolher uma nova senha.',
    button: 'Redefinir minha senha',
    templateKey: 'RESEND_RECOVERY_TEMPLATE_ID'
  }
}

const response = (status, message, headers = {}) => Response.json(
  message ? { error: { http_code: status, message } } : {},
  { status, headers: { 'Cache-Control': 'no-store', ...headers } }
)

function origin(value) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.href !== url.origin + '/') throw new Error('Origem inválida')
  return url.origin
}

function renderMessage(copy, link) {
  const href = link.replaceAll('&', '&amp;')
  const footer = 'Este link expira e só pode ser usado uma vez. Se você não fez esta solicitação, ignore este e-mail.'
  return {
    subject: copy.subject,
    text: [copy.heading, copy.body, link, footer].join('\n\n'),
    html: `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${copy.heading}</title></head>
    <body style="background:#f4f7fb;color:#14233b;font-family:Arial,sans-serif;margin:0;padding:24px">
      <div style="max-width:520px;background:#fff;margin:0 auto;border:1px solid #dce5f2;border-radius:14px;padding:24px">
        <p style="color:#194bb1;font-weight:bold">MeuCliente</p>
        <h1 style="font-size:24px">${copy.heading}</h1>
        <p style="line-height:1.6">${copy.body}</p>
        <p><a href="${href}" style="display:inline-block;background:#194bb1;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:bold">${copy.button}</a></p>
        <p style="color:#40516c;line-height:1.6">${footer}</p>
      </div>
    </body></html>`
  }
}

export function createAuthEmailHandler(env = process.env, sendEmail, pause = wait) {
  return async request => {
    if (request.method !== 'POST') return response(405, 'Método inválido.', { Allow: 'POST' })
    if (!env.SUPABASE_SEND_EMAIL_HOOK_SECRET || !env.RESEND_API_KEY) {
      return response(503, 'O envio de e-mail está indisponível.')
    }
    let event
    try {
      const headers = Object.fromEntries(request.headers)
      const secret = env.SUPABASE_SEND_EMAIL_HOOK_SECRET.trim().replace(/^v1,/, '')
      event = new Webhook(secret).verify(await request.text(), headers)
    } catch {
      return response(401, 'Assinatura inválida.')
    }

    const { email_action_type: action, token_hash: token } = event?.email_data ?? {}
    const recipient = event?.user?.email
    const copy = Object.hasOwn(messages, action) ? messages[action] : null
    if (!copy || typeof token !== 'string' || !/^[\w-]{16,256}$/.test(token)
      || typeof recipient !== 'string' || !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(recipient)) {
      return response(400, 'Evento de e-mail inválido.')
    }

    const from = env.RESEND_FROM_EMAIL?.trim() || 'Arthur <onboarding@resend.dev>'
    if (/@resend\.dev\b/i.test(from)
      && recipient.toLowerCase() !== env.RESEND_TEST_RECIPIENT?.trim().toLowerCase()) {
      return response(403, 'O serviço de e-mail não pode enviar para este endereço.')
    }

    try {
      const redirect = origin(env.AUTH_EMAIL_APP_ORIGIN) + copy.path
      const link = new URL('/auth/v1/verify', origin(env.VITE_SUPABASE_URL))
      link.search = new URLSearchParams({ token, type: action, redirect_to: redirect }).toString()
      const templateId = env[copy.templateKey]?.trim()
      const content = templateId
        ? { template: { id: templateId, variables: { ACTION_URL: link.href } } }
        : renderMessage(copy, link.href)
      const key = createHash('sha256').update(JSON.stringify([action, recipient, token])).digest('hex')
      const payload = { from, to: [recipient], ...content }
      const send = sendEmail ?? new Resend(env.RESEND_API_KEY).emails
      const signal = AbortSignal.timeout(3200)
      const options = { idempotencyKey: `meucliente-auth/${key}`, signal }
      let result = await send.send(payload, options)
      const status = result.error?.statusCode
      const retryAfter = result.headers?.['retry-after']
      const retryDelay = retryAfter == null ? 250
        : /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now()
      if ((status === null || status >= 500 || status === 429
        || result.error?.name === 'concurrent_idempotent_requests')
        && retryDelay <= 500 && !signal.aborted) {
        await pause(Math.max(250, retryDelay))
        result = await send.send(payload, options)
      }
      if (result.error || !result.data?.id) {
        console.error('Resend recusou e-mail de autenticação', { status: result.error?.statusCode ?? null })
        return response(503, 'Não foi possível enviar o e-mail. Tente novamente em instantes.')
      }
      console.info('Resend aceitou e-mail de autenticação', { id: result.data.id })
      return response(200)
    } catch {
      console.error('Falha interna no envio de e-mail de autenticação')
      return response(503, 'Não foi possível enviar o e-mail. Tente novamente em instantes.')
    }
  }
}

export default { fetch: createAuthEmailHandler() }
