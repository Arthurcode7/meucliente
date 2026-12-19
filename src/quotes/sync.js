import {get,keys,set,del} from 'idb-keyval'
import {request} from './view.js'

const prefix=ctx=>'quote:'+ctx.session.user.id+':'+ctx.org.id+':'
export async function pending(ctx){
 return (await keys().catch(()=>[])).filter(k=>String(k).startsWith(prefix(ctx))).map(k=>k.split(':').at(-1))
}
export async function recoveryKey(ctx){
 const {secret}=await request('recovery',{},ctx)
 const material=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret))
 return crypto.subtle.importKey('raw',material,'AES-GCM',false,['encrypt','decrypt'])
}
function params(key,iv){return {name:'AES-GCM',iv,additionalData:new TextEncoder().encode(key)}}
export async function restore(ctx,id,secret){
 if(!id)return
 const key=prefix(ctx)+id
 const cached=await get(key).catch(()=>null)
 if(!cached)return
 if(Date.now()-cached.time>7*86400000){await del(key);return}
 const data=await crypto.subtle.decrypt(params(key,cached.iv),secret,cached.encrypted)
 return {...JSON.parse(new TextDecoder().decode(data)),local:true}
}
export function sync(ctx,q,node,secret){
 const key=prefix(ctx)+q.id
 let dirty=false,timer,job,change=0,local=Promise.resolve()
 const message=t=>node.textContent=t
 function remember(){
  const version=change
  local=local.then(async()=>{
   if(version!==change)return
   const iv=crypto.getRandomValues(new Uint8Array(12))
   const data=new TextEncoder().encode(JSON.stringify(q))
   const encrypted=await crypto.subtle.encrypt(params(key,iv),secret,data)
   await set(key,{iv,encrypted,time:Date.now()})
  }).catch(()=>message('Armazenamento local indisponível. Salve antes de sair.'))
 }
 function mark(){
  dirty=true;change++;remember()
  clearTimeout(timer)
  message(navigator.onLine?'Salvando…':'Aguardando conexão')
  timer=setTimeout(()=>flush().catch(()=>{}),850)
 }
 async function flush(){
  clearTimeout(timer)
  if(job){await job;return flush()}
  if(!dirty)return
  const generation=change
  if(!navigator.onLine){message('Aguardando conexão');throw Error('Aguardando conexão')}
  message('Salvando…')
  job=(async()=>{
   try{
    const {id,revision,doc,customer,costs}=q
    // Referências valem apenas no mesmo rascunho, posição e revisão.
    const originals=doc.photos.slice()
    const photos=originals.map(({data,caption,show,digest,slot},i)=>digest&&slot===i&&revision?{caption,show,digest}:{caption,show,data})
    const result=await request('save',{id,revision,doc:{...doc,photos},customer,costs:costs||undefined},ctx)
    if(costs&&!result.costsSaved)throw Error('Atualize o servidor para salvar os custos.')
    originals.forEach((photo,slot)=>Object.assign(photo,{slot,digest:result.digests?.[slot]}))
    delete result.digests
    Object.assign(q,result)
    if(generation===change){
     dirty=false;local=local.then(async()=>{await del(key);if(q.recoveredFrom)await del(prefix(ctx)+q.recoveredFrom)}).catch(()=>{})
     message(q.number+' · v'+q.version+' · Alterações salvas')
     if(node.isConnected)history.replaceState({},'','/app/orcamentos?id='+id)
    }else remember()
   }catch(err){
    message(navigator.onLine?'Falha ao salvar · '+err.message:'Aguardando conexão')
    throw err
   }finally{job=null}
  })()
  await job
  if(dirty)return flush()
 }
 function online(){if(dirty&&node.isConnected)flush().catch(()=>{})}
 function suspend(){clearTimeout(timer);window.removeEventListener('online',online)}
 function resume(){
  if(!node.isConnected)return
  window.addEventListener('online',online)
  if(navigator.onLine)online()
 }
 window.addEventListener('pagehide',suspend)
 window.addEventListener('pageshow',resume)
 window.addEventListener('online',online)
 const cleanup=new MutationObserver(()=>{
  if(!node.isConnected){
   window.removeEventListener('online',online)
   window.removeEventListener('pagehide',suspend)
   window.removeEventListener('pageshow',resume)
   cleanup.disconnect()
  }
 })
 cleanup.observe(document.querySelector('#app'),{childList:true,subtree:true})
 return {mark,flush}
}
