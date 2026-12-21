import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import quotes from '../api/quotes.js'

test('CSP limita as conexões e protege a navegação em links de acesso',()=>{
 const headers=JSON.parse(readFileSync('vercel.json')).headers.find(h=>h.source==='/(.*)').headers
 const get=k=>headers.find(h=>h.key===k).value
 const csp=get('Content-Security-Policy')
 assert.doesNotMatch(csp,/\*|unsafe-inline|unsafe-eval/)
 assert.match(csp,/frame-ancestors 'none'/)
 assert.equal(get('Referrer-Policy'),'no-referrer')
 assert.equal(get('X-Frame-Options'),'DENY')
})
test('Proxy rejeita corpo excessivo antes do encaminhamento',async t=>{
 const env={...process.env}
 t.after(()=>{process.env=env})
 delete process.env.SUPABASE_SERVICE_ROLE_KEY
 process.env.VITE_SUPABASE_URL='https://example.invalid'
 const res={setHeader(){},end(){}}
 await quotes({headers:{'content-type':'application/json'},method:'POST',body:{data:'x'.repeat(3500000)}},res)
 assert.equal(res.statusCode,413)
})
