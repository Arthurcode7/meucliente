import {randomUUID} from 'node:crypto'
import {test,expect} from '@playwright/test'
import {fresh,states} from '../src/quotes/model.js'

const auth='http://127.0.0.1:54321'
const origin='http://127.0.0.1:4173'
const inbox='http://127.0.0.1:54324/api/v1/'
const api=origin+'/api/quotes'

async function signup(page,request){
 const email='qa-'+randomUUID()+'@example.test'
 const password='Teste!'+randomUUID()
 const click=name=>page.getByRole('button',{name,exact:true}).click()
 await page.goto('/cadastro')
 await page.getByLabel('Nome do responsável').fill('Pessoa Exemplo')
 await page.getByLabel('Nome da empresa').fill('Empresa Exemplo')
 await page.getByLabel('E-mail',{exact:true}).fill(email)
 await page.getByLabel('Senha',{exact:true}).fill(password)
 await page.getByLabel('Confirme a senha').fill(password)
 await click('Criar minha conta')
 await expect(page.locator('#auth-form [role=status]')).toBeVisible()
 let url
 await expect.poll(async()=>{
  const result=await request.get(inbox+'search',{params:{query:'to:'+email}})
  const mail=(await result.json()).messages?.[0]
  if(!mail)return false
  const {HTML,Text}=await (await request.get(inbox+'message/'+mail.ID)).json()
  url=(HTML||Text||'').replaceAll('&amp;','&').match(/https?:\/\/[^\s"'<>]+/g)?.find(s=>s.startsWith(auth+'/auth/v1/verify?')&&s.includes('type=signup'))
  return Boolean(url)
 },{timeout:20000}).toBe(true)
 await page.goto(url)
 await page.getByRole('combobox',{name:'Segmento',exact:true}).selectOption('Oficina mecânica')
 await click('Concluir configuração')
 await expect(page.locator('.metrics')).toBeVisible()
}

test('Orçamentos | somente uma decisão concorrente e invalidação da versão substituída',async({page,request,baseURL})=>{
 test.skip(process.env.MEUCLIENTE_TEST_SUPABASE!=='1'||!process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.VITE_SUPABASE_URL!==auth||baseURL!==origin,'Somente Supabase local e Mailpit')
 test.setTimeout(90000)
 await page.route('**/*',route=>[auth,origin].includes(new URL(route.request().url()).origin)?route.continue():route.abort())
 await signup(page,request)
 try{
  const listing=page.waitForRequest(r=>r.url()===api&&r.postDataJSON().a==='list')
  await page.goto('/app/orcamentos')
  const req=await listing
  const {authorization}=req.headers()
  const {org}=req.postDataJSON()
  const owner=async(a,body)=>{
   const r=await request.post(api,{headers:{authorization},data:{a,org,...body}})
   expect(r.status(),a).toBe(200)
   return r.json()
  }
  const submit=data=>request.post(api,{data})
  const doc=fresh({org:{name:'Empresa Exemplo'}})
  doc.client.name='Cliente Exemplo'
  Object.assign(doc.items[0],{name:'Serviço',price:'150'})
  const version=async source=>{
   const id=randomUUID()
   const draft=await owner('save',{id,doc,customer:null,revision:0,source})
   const issued=await owner('issue',{id,revision:draft.revision})
   const {token}=await owner('share',{id,revision:issued.revision})
   return {id,token,fingerprint:issued.fingerprint}
  }
  const previous=await version()
  doc.items[0].price='175'
  const {id,token,fingerprint}=await version(previous.id)
  expect((await submit({a:'read',token:previous.token})).status()).toBe(410)
  expect((await submit({a:'refuse',token:previous.token,fingerprint:previous.fingerprint})).status()).toBe(410)
  expect((await owner('get',{id:previous.id})).state).toBe('cancelled')
  const decisions=await Promise.all([
   submit({a:'approve',token,fingerprint,name:'Cliente Exemplo',consent:true,strokes:[[[0,0],[200,100],[200,210],[600,0]]]}),
   submit({a:'refuse',token,fingerprint,reason:'Prazo'})
  ])
  expect(decisions.map(r=>r.status()).sort()).toEqual([200,409])
  const winner=decisions[0].ok()?'approved':'refused'
  const stored=await owner('get',{id})
  expect(stored.state).toBe(winner)
  expect(stored.decision.hash).toBe(fingerprint)
  expect(stored.total).toBe(17500)
  expect(stored.version).toBe(2)
  expect(stored.events.filter(x=>['approve','refuse'].includes(x.action))).toHaveLength(1)
  await page.reload()
  await expect(page.locator('.q-row').filter({hasText:'v2'}).locator('.pill')).toHaveText(states[winner])
 }finally{
  await page.goto('/app/configuracoes')
  await page.getByRole('button',{name:'Excluir minha conta',exact:true}).click()
  await page.getByLabel('Digite EXCLUIR para confirmar').fill('EXCLUIR')
  await page.getByRole('button',{name:'Confirmar exclusão',exact:true}).click()
  await expect(page).toHaveURL('/')
 }
})
