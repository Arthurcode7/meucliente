import {randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {test,expect} from '@playwright/test'
import {fresh,states} from '../src/quotes/model.js'

const auth='http://127.0.0.1:54321'
const origin='http://127.0.0.1:4173'
const inbox='http://127.0.0.1:54324/api/v1/'
const api=origin+'/api/quotes'

async function signup(page,request,email='qa-'+randomUUID()+'@example.test',token){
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
 if(token){
  await page.locator("#team-join summary").click()
  await page.locator("#team-join input[name=token]").fill(token)
  await click("Entrar na equipe")
  await expect(page.locator(".metrics")).toBeVisible()
  return
 }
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

test('Administração | conta comum, autorização, exportação e revogação',async({browser,page,request,baseURL},info)=>{
 test.skip(process.env.TEST_ACCOUNT!=='true'||process.env.ENV!=='staging'||process.env.VITE_SUPABASE_URL!==auth||baseURL!==origin||!process.env.QA_ADMIN_DB,'Exige banco descartável local')
 test.setTimeout(75000)
 const email='qa-admin-'+randomUUID()+'@example.test'
 const db=query=>execFileSync('psql',['-X','-h','127.0.0.1','-v','ON_ERROR_STOP=1','-d',process.env.QA_ADMIN_DB,'-c',query])
 await signup(page,request,email)
 const checked=page.waitForRequest(r=>r.url().endsWith('/rpc/is_super_admin')&&r.method()==='POST')
 await page.goto('/app/admin')
 const {authorization,apikey}=(await checked).headers()
 await expect(page.getByText('Acesso restrito ao administrador do MeuCliente.')).toBeVisible()
 const call=(section,filters={})=>request.post(auth+'/rest/v1/rpc/admin_read',{headers:{authorization,apikey},data:{section,filters}})
 for(const section of ['dashboard','export','payments','audit'])expect((await call(section)).status()).toBe(403)
 const id="(select id from auth.users where email='"+email+"')"
 db('insert into public.platform_admins(user_id) values('+id+')')
 try{
  for(const width of [360,1440]){
   await page.setViewportSize({width,height:850})
   for(const route of ['','/oficinas','/pagamentos','/alertas','/auditoria']){
    await page.goto('/app/admin'+route)
    await expect(page.locator('#mc-admin')).toBeVisible()
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    if(!route)await page.screenshot({path:info.outputPath('admin-'+width+'.png')})
    if(route==='/oficinas'){
     const download=page.waitForEvent('download')
     page.on('dialog',dialog=>dialog.accept())
     await page.locator('[data-csv]').click()
     expect((await download).suggestedFilename()).toMatch(/\.csv$/)
     page.removeAllListeners('dialog')
    }
   }
  }
  const shop=await browser.newPage({baseURL})
  try{
   const mail='qa-office-'+randomUUID()+'@example.test'
   await signup(shop,request,mail)
   const result=await (await call('companies',{q:mail})).json()
   expect(result.total).toBe(1)
   await page.goto('/app/admin/oficinas/'+result.rows[0].id)
   await expect(page.locator('[data-action=release]')).toHaveCount(0)
   await page.getByRole('button',{name:'Liberar acesso',exact:true}).click()
   const dialog=page.locator('#dialog')
   await dialog.locator('[name=plan]').selectOption('business')
   await dialog.getByRole('button',{name:'3 dias',exact:true}).click()
   await expect(dialog.locator('[name=days]')).toHaveValue('3')
   await expect(dialog.locator('output')).toContainText('Vencimento previsto')
   await dialog.locator('[name=days]').fill('12')
   await dialog.locator('[name=reason]').fill('Cortesia QA')
   await dialog.getByRole('button',{name:'Confirmar',exact:true}).click()
   await expect(dialog).not.toBeVisible()
   const updated=await (await call('companies',{q:mail})).json()
   expect(updated.rows[0].plan).toBe('business')
   const start=Math.max(Date.now(),Date.parse(result.rows[0].due)||0)
   expect(Math.round((Date.parse(updated.rows[0].due)-start)/86400000)).toBe(12)
   for(const action of ['block','unblock']){
    await page.locator('[data-action="'+action+'"]').click()
    await page.locator('#dialog [name=reason]').fill('Validação local')
    await page.locator('#dialog').getByRole('button',{name:'Confirmar',exact:true}).click()
    await expect(page.locator('#dialog')).not.toBeVisible()
    await shop.goto('/app')
    await expect(shop.locator(action==='block'?'#access-limit [data-checkout]':'.metrics')).toBeVisible()
   }
  }finally{await shop.close()}
 }finally{db('delete from public.platform_admins where user_id='+id)}
 expect((await call('dashboard')).status()).toBe(403)
})

test('Equipe | vagas concorrentes, ingresso e remoção',async({browser,page,request,baseURL})=>{
 test.skip(process.env.MEUCLIENTE_TEST_SUPABASE!=='1'||process.env.VITE_SUPABASE_URL!==auth||baseURL!==origin,'Somente QA local')
 test.setTimeout(60000)
 const rpc=auth+'/rest/v1/rpc/team_command'
 const staff=await browser.newPage({baseURL})
 try{
  for(const tab of [page,staff])await tab.route('**/*',route=>[auth,origin].includes(new URL(route.request().url()).origin)?route.continue():route.abort())
  await signup(page,request,'qa-team-'+randomUUID()+'@example.test')
  const start=page.waitForRequest(r=>r.url()===rpc&&r.method()==='POST')
  await page.goto('/app/configuracoes')
  const req=await start
  const {authorization,apikey}=req.headers()
  const {org}=req.postDataJSON().payload
  const call=(action,payload={})=>request.post(rpc,{headers:{apikey,authorization},data:{action,payload:{org,...payload}}})
  await expect(page.locator('#team-settings')).toContainText('1 de 3 vagas')
  const answers=await Promise.all(Array.from({length:6},async()=>{
   const email='qa-staff-'+randomUUID()+'@example.test'
   const res=await call('invite',{email,crm:true,quotes:true})
   return {email,ok:res.ok(),status:res.status(),...await res.json()}
  }))
  expect(answers.filter(a=>a.ok).length).toBe(2)
  expect(answers.filter(a=>a.status===400&&a.message.includes('Limite')).length).toBe(4)
  const winner=answers.find(a=>a.ok)
  const join=staff.waitForRequest(r=>r.url()===rpc&&r.method()==='POST')
  await signup(staff,request,winner.email,winner.token)
  const headers={apikey,authorization:(await join).headers().authorization}
  const list=await (await call('list')).json()
  expect(list.used).toBe(3)
  const members=()=>request.get(auth+'/rest/v1/organizations?id=eq.'+org+'&select=id',{headers}).then(r=>r.json())
  expect(await members()).toEqual([{id:org}])
  expect((await call('remove',{id:list.members.find(m=>m.role==='member').id})).ok()).toBe(true)
  expect(await members()).toEqual([])
  await page.reload()
  await expect(page.locator('#team-settings')).toContainText('2 de 3 vagas')
 }finally{await staff.close()}
})
