export const emailCooldownSeconds = 60
const memory = new Map()
const storageKey = flow => 'meucliente.auth-email.' + flow

export function remainingEmailWait(flow, now = Date.now()) {
 const key = storageKey(flow)
 let deadline = memory.get(key) ?? 0
 try { deadline = Math.max(deadline, Number(localStorage.getItem(key)) || 0) } catch { /* Storage may be unavailable. */ }
 return Math.max(0, Math.ceil((deadline - now) / 1000))
}

function rememberWait(flow, seconds) {
 const key = storageKey(flow)
 const deadline = Date.now() + seconds * 1000
 memory.set(key, deadline)
 try { localStorage.setItem(key,String(deadline)) } catch { /* Keep the wait in memory. */ }
}

function serverWait(error) {
 // Auth provides a remaining duration in some frequency errors, but not in quota errors.
 const match = /after\s+(\d+)\s+seconds?\b/i.exec(error.message ?? '')
 return match ? Math.max(1, Number(match[1])) : emailCooldownSeconds
}

export async function requestAuthEmail(flow, request) {
 const send = async lock => {
  if (!lock) return { busy:true }
  if (remainingEmailWait(flow)) return { waiting:true }
  const result = await request()
  if (result.error?.status===429 || result.error?.code==='over_email_send_rate_limit') {
   rememberWait(flow,serverWait(result.error))
   return { waiting:true }
  }
  if (!result.error && !result.data?.session) rememberWait(flow,emailCooldownSeconds)
  return { result }
 }
 // Serializes requests from tabs of the same origin where Web Locks is supported.
 if (globalThis.navigator?.locks) {
  return navigator.locks.request(storageKey(flow),{ifAvailable:true},send)
 }
 return send(true)
}
