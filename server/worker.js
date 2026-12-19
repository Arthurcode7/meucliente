// A lista é injetada pelo Vite. Só caminhos exatos do build público.
const files=new Set('__FILES__')
const version='meucliente-__BUILD__'
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const name of await caches.keys()){
  if(name.startsWith('meucliente-')&&name!==version)await caches.delete(name)
 }
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 const r=event.request,url=new URL(r.url)
 if(r.method!=='GET'||r.headers.has('authorization')||url.origin!==self.location.origin)return
 if(r.mode==='navigate'){
  const offline=()=>new Response('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MeuCliente</title><h1>Sem conexão</h1><p>Conecte-se à internet e recarregue esta página para acessar o MeuCliente.</p></html>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})
  event.respondWith(self.navigator.onLine===false?offline():fetch(r).catch(offline))
  return
 }
 if(url.search||!files.has(url.pathname)||!['script','style','font','image'].includes(r.destination))return
 event.respondWith((async()=>{
  const cache=await caches.open(version).catch(()=>null)
  const hit=await cache?.match(r).catch(()=>null)
  if(hit)return hit
  const response=await fetch(r)
  if(cache&&response.status===200&&!response.redirected&&
   /^(text\/(css|javascript)|application\/javascript|font\/woff2|image\/(png|svg\+xml))/.test(response.headers.get('content-type'))&&
   !/no-store|private/i.test(response.headers.get('cache-control'))){
   event.waitUntil(cache.put(r,response.clone()).catch(()=>{}))
  }
  return response
 })())
})
