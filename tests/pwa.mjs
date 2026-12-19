// Rode com node tests/pwa.mjs depois do build.
import {preview} from 'vite'
import {chromium} from '@playwright/test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
let updated=false
const app=await preview({configFile:false,preview:{host:'127.0.0.1',port:4197,strictPort:true},plugins:[{
 name:'second-build',configurePreviewServer(server){
  server.middlewares.use('/sw.js',(req,res)=>{
   res.setHeader('Content-Type','text/javascript')
   const code=readFileSync('dist/sw.js','utf8')
   res.end(updated?code.replace('meucliente-','meucliente-next-'):code)
  })
 }
}]})
const browser=await chromium.launchPersistentContext('',{executablePath:process.env.MEUCLIENTE_CHROMIUM})
try{
 const page=await browser.newPage()
 const cdp=await page.context().newCDPSession(page)
 await page.goto('http://127.0.0.1:4197')
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
 const {installabilityErrors:errors}=await cdp.send('Page.getInstallabilityErrors')
 assert.deepEqual(errors,[])
 await page.reload()
 await page.evaluate(async()=>{
  await document.fonts.ready
  await fetch('/api/quotes',{method:'POST',body:'{}'}).catch(()=>{})
  await fetch('/app/clientes')
 })
 await page.waitForFunction(async()=> (await caches.keys()).length===1)
 const urls=await page.evaluate(async()=> (await (await caches.open((await caches.keys())[0])).keys()).map(r=>new URL(r.url).pathname))
 assert.ok(urls.some(x=>x.endsWith('.js'))&&urls.some(x=>x.endsWith('.css')))
 assert.ok(urls.every(x=>x.startsWith('/assets/')||['/meucliente.svg','/icon-192.png','/icon-512.png','/maskable-512.png','/icon-180.png'].includes(x)))
 console.log('Manifesto aceito e cache público',urls)
 updated=true
 await page.evaluate(async()=>{await (await navigator.serviceWorker.ready).update()})
 await page.waitForFunction(async()=>{const names=await caches.keys();return names.every(x=>x.includes('-next-'))})
 await page.reload()
 await page.waitForFunction(async()=> (await caches.keys()).some(x=>x.includes('-next-')))
 await page.context().setOffline(true)
 await page.locator('#network').waitFor()
 await page.reload({waitUntil:'domcontentloaded'})
 await page.getByText('Sem conexão',{exact:true}).waitFor()
 console.log('Atualização, limpeza e navegação sem conexão OK')
 if(process.env.TEST_INSTALL==='1'){
  await browser.setOffline(false)
  await page.reload()
  const manifestId=page.url()
  await cdp.send('PWA.install',{manifestId,installUrlOrBundleUrl:manifestId})
  try{
   await cdp.send('PWA.launch',{manifestId})
   console.log('Instalação e abertura em perfil descartável OK')
  }finally{await cdp.send('PWA.uninstall',{manifestId})}
 }
}finally{
 await browser.close()
 app.httpServer.close()
}
