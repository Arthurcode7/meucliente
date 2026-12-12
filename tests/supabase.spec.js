import { randomUUID } from 'node:crypto'
import { test,expect } from '@playwright/test'

const enabled=process.env.MEUCLIENTE_TEST_SUPABASE==='1'
test.skip(!enabled,'Requer Supabase CLI local com e-mail de confirmação e Mailpit.')
const inbox='http://127.0.0.1:54324'
const email='qa-'+randomUUID()+'@example.test'
const password='MeuCliente!Teste'+randomUUID()
const newPassword='MeuCliente!Nova'+randomUUID()

async function emailLink(request,kind,address=email) {
 let found
 await expect.poll(async()=>{
  const response=await request.get(inbox+'/api/v1/search',{params:{query:'to:'+address}})
  if(!response.ok()) return false
  for(const message of (await response.json()).messages??[]) {
   const detail=await request.get(inbox+'/api/v1/message/'+message.ID)
   if(!detail.ok()) continue
   const {HTML,Text}=await detail.json()
   const text=(HTML||Text||'').replaceAll('&amp;','&')
   const links=text.match(/https?:\/\/[^\s"'<>]+/g)??[]
   found=links.find(href=>href.includes('/auth/v1/verify')&&href.includes('type='+kind))
   if(found) return true
  }
  return false
 },{timeout:20_000}).toBe(true)
 return found
}
async function login(page,secret) {
 await page.goto('/entrar')
 await page.getByLabel('E-mail',{exact:true}).fill(email)
 await page.getByLabel('Senha',{exact:true}).fill(secret)
 await page.getByRole('button',{name:'Entrar',exact:true}).click()
}
async function cta(page,name) { await page.getByRole('button',{name,exact:true}).click() }
test('Auth real, cadastro, confirmação, onboarding, CRM, recuperação e logout',async({page,request})=>{
 test.setTimeout(90_000)
 await page.goto('/cadastro')
 await page.getByLabel('Nome do responsável').fill('Responsável Teste')
 await page.getByLabel('Nome da empresa').fill('Empresa Teste')
 await page.getByLabel('E-mail',{exact:true}).fill(email)
 await page.getByLabel('Senha',{exact:true}).fill(password)
 await page.getByLabel('Confirme a senha').fill(password+'X')
 await cta(page,'Criar minha conta')
 await expect(page.getByText('As senhas precisam ser iguais.')).toBeVisible()
 await page.getByLabel('Confirme a senha').fill(password)
 await cta(page,'Criar minha conta')
 await expect(page.getByText('Confira sua caixa de entrada',{exact:false})).toBeVisible()
 await page.goto(await emailLink(request,'signup'))
 await expect(page).toHaveURL(/\/onboarding$/)
 await page.setViewportSize({width:360,height:800})
 await page.getByRole('combobox',{name:'Segmento',exact:true}).selectOption('Barbearia')
 const field=await page.getByLabel('Nome do campo').first().boundingBox()
 const type=await page.getByRole('combobox',{name:'Tipo',exact:true}).first().boundingBox()
 expect(field.width).toBeGreaterThan(160)
 expect(type.x).toBeCloseTo(field.x)
 expect(type.y).toBeGreaterThan(field.y+field.height)
 await cta(page,'Concluir configuração')
 await expect(page.getByRole('heading',{name:'Olá, Responsável!'})).toBeVisible()
 await page.setViewportSize({width:390,height:844})
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
 await page.getByRole('link',{name:'Novo cliente',exact:true}).click()
 await page.getByLabel('Nome completo').fill('Cliente Fictício')
 await page.getByLabel('Telefone',{exact:true}).fill('+1 202 555 0100')
 await page.getByLabel('Corte preferido').fill('Clássico')
 await cta(page,'Salvar cliente')
 await expect(page.getByRole('heading',{name:/Cliente Fictício/})).toBeVisible()
 await expect(page).toHaveTitle('Perfil do cliente — MeuCliente')
 await expect(page.getByRole('link',{name:'WhatsApp'})).toHaveAttribute('href','https://wa.me/12025550100')
 await cta(page,'Registrar')
 await page.getByLabel('Título').fill('Corte de teste')
 await page.getByLabel('Valor em reais (opcional)').fill('12,45')
 await cta(page,'Salvar atendimento')
 await expect(page.getByText('Corte de teste',{exact:true})).toBeVisible()
 await page.getByRole('link',{name:'Editar cliente',exact:true}).click()
 await page.getByLabel('Nome completo').fill('Cliente Renomeado')
 await cta(page,'Salvar cliente')
 await cta(page,'Arquivar')
 await expect(page.getByText('Arquivado',{exact:true})).toBeVisible()
 await cta(page,'Restaurar')
 await page.getByRole('link',{name:'Clientes',exact:true}).first().click()
 await page.getByLabel('Pesquisar').fill('Renomeado')
 await cta(page,'Buscar')
 await expect(page.getByRole('link',{name:/Cliente Renomeado/})).toBeVisible()
 const table=page.getByRole('table',{name:'Clientes'})
 await expect(table.getByRole('columnheader')).toHaveText(['Cliente','Telefone','Tags','Status'])
 await expect(table.getByRole('row')).toHaveCount(2)
 await expect(page).toHaveTitle('Clientes — MeuCliente')
 await page.getByRole('link',{name:'Configurações',exact:true}).click()
 for(const [segment,added,removed] of [['Oficina mecânica','Placa do veículo','Corte preferido'],['Barbearia','Corte preferido','Placa do veículo']]) {
  await page.getByRole('combobox',{name:'Segmento',exact:true}).selectOption(segment)
  await expect(page.locator('#segment-fields')).toContainText(added)
  await cta(page,'Salvar informações')
  const modal=page.getByRole('dialog')
  await expect(modal.getByRole('radio',{name:/Desativar/})).toBeChecked()
  await expect(modal).toContainText(removed)
  await cta(page,'Confirmar alteração')
  await expect(page.getByText('Informações atualizadas.')).toBeVisible()
  await expect(page.locator('#segment-fields')).toBeHidden()
  await page.goto('/app/clientes/novo')
  await expect(page.getByLabel(added)).toBeVisible()
  await expect(page.getByLabel(removed)).toHaveCount(0)
  await page.goto('/app/configuracoes')
  await expect(page.getByRole('combobox',{name:'Segmento',exact:true})).toHaveValue(segment)
 }
 const change=async(segment,policy)=>{
  await page.getByRole('combobox',{name:'Segmento',exact:true}).selectOption(segment)
  await cta(page,'Salvar informações')
  await page.getByRole('radio',{name:policy}).check()
  await cta(page,'Confirmar alteração')
 }
 await change('Oficina mecânica',/Manter os campos/)
 await expect(page.locator('#segment-fields')).toBeHidden()
 await page.goto('/app/clientes/novo')
 await expect(page.getByLabel('Corte preferido')).toBeVisible()
 await expect(page.getByLabel('Placa do veículo')).toBeVisible()
 await page.goto('/app/configuracoes')
 await change('Barbearia',/Excluir os campos/)
 await page.getByLabel('Digite EXCLUIR para confirmar').fill('NÃO')
 await cta(page,'Confirmar exclusão')
 await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
 await cta(page,'Cancelar')
 await page.reload()
 await expect(page.getByRole('combobox',{name:'Segmento',exact:true})).toHaveValue('Oficina mecânica')
 await change('Barbearia',/Excluir os campos/)
 await page.getByLabel('Digite EXCLUIR para confirmar').fill('EXCLUIR')
 await cta(page,'Confirmar exclusão')
 await expect(page.getByRole('dialog')).toBeHidden()
 await page.reload()
 await expect(page.getByRole('combobox',{name:'Segmento',exact:true})).toHaveValue('Barbearia')
 await expect(page.getByText('Placa do veículo',{exact:true})).toHaveCount(0)
 const download=page.waitForEvent('download')
 await cta(page,'Exportar clientes em CSV')
 expect((await download).suggestedFilename()).toMatch(/^meucliente-.*\.csv$/)
 await cta(page,'Sair da conta')
 await expect(page).toHaveURL(/\/entrar$/)
 await page.goto('/app/clientes')
 await expect(page).toHaveURL(/\/entrar$/)
 await login(page,password)
 await expect(page).toHaveURL(/\/app$/)
 await cta(page,'Sair da conta')
 await page.getByRole('link',{name:'Esqueci minha senha'}).click()
 await page.getByLabel('E-mail').fill(email)
 await cta(page,'Enviar link')
 await expect(page.getByText('Se o endereço estiver cadastrado',{exact:false})).toBeVisible()
 const duplicate=await request.post('http://127.0.0.1:54321/auth/v1/recover',{
  headers:{apikey:process.env.VITE_SUPABASE_PUBLISHABLE_KEY},
  data:{email}
 })
 expect(duplicate.status()).toBe(429)
 expect((await duplicate.json()).error_code).toBe('over_email_send_rate_limit')
 await page.goto(await emailLink(request,'recovery'))
 await page.getByLabel('Senha',{exact:true}).fill(newPassword)
 await page.getByLabel('Confirme a senha').fill(newPassword)
 await cta(page,'Salvar nova senha')
 await expect(page).toHaveURL(/\/app$/)
 await cta(page,'Sair da conta')
 await login(page,newPassword)
 await expect(page).toHaveURL(/\/app$/)
 await page.getByRole('link',{name:'Clientes',exact:true}).first().click()
 await page.getByRole('link',{name:/Cliente Renomeado/}).click()
 await page.locator('#delete-customer').click()
 await cta(page,'Confirmar exclusão')
 await expect(page.getByText('Nenhum cliente encontrado',{exact:true})).toBeVisible()
 await page.getByRole('link',{name:'Configurações',exact:true}).click()
 await cta(page,'Excluir minha conta')
 await page.getByLabel('Digite EXCLUIR para confirmar').fill('EXCLUIR')
 await cta(page,'Confirmar exclusão')
 await expect(page).toHaveURL('/')
})

async function newCustomer(page,name) {
 await page.goto('/app/clientes/novo')
 await page.getByLabel('Nome completo').fill(name)
 await cta(page,'Salvar cliente')
 await expect(page.getByRole('heading',{name,exact:true})).toBeVisible()
}

test.describe('Regressões do painel',()=>{
 test.beforeEach(async({page,request})=>{
  const address='qa-'+randomUUID()+'@example.test'
  await page.setViewportSize({width:360,height:800})
  await page.goto('/cadastro')
  await page.getByLabel('Nome do responsável').fill('Pessoa Exemplo')
  await page.getByLabel('Nome da empresa').fill('Empresa Exemplo')
  await page.getByLabel('E-mail',{exact:true}).fill(address)
  await page.getByLabel('Senha',{exact:true}).fill(password)
  await page.getByLabel('Confirme a senha').fill(password)
  await cta(page,'Criar minha conta')
  await expect(page.locator('#auth-form [role=status]')).toBeVisible()
  await page.goto(await emailLink(request,'signup',address))
  await page.getByRole('combobox',{name:'Segmento',exact:true}).selectOption('Oficina mecânica')
  await cta(page,'Concluir configuração')
  await expect(page.locator('.metrics')).toBeVisible()
 })

 test.afterEach(async({page},info)=>{
  if(info.status!=='passed') return
  await page.goto('/app/configuracoes')
  await cta(page,'Excluir minha conta')
  await page.getByLabel('Digite EXCLUIR para confirmar').fill('EXCLUIR')
  await cta(page,'Confirmar exclusão')
  await expect(page).toHaveURL('/')
 })

 test('alinha indicadores no celular e orienta o primeiro atendimento',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.evaluate(()=>document.fonts.ready)
  const positions=await page.locator('.metric strong').evaluateAll(values=>values.map(v=>v.offsetTop))
  expect(positions).toHaveLength(4)
  expect(positions[0]).toBe(positions[1])
  expect(positions[2]).toBe(positions[3])
  await page.getByRole('link',{name:'Registrar atendimento'}).click()
  await expect(page.getByText(/Primeiro cliente/)).toBeVisible()
  await expect(page.getByRole('button',{name:'Salvar atendimento'})).toBeDisabled()
  await cta(page,'Fechar')
 })

 test('edita pelo perfil e pela lista sem trocar o cliente',async({page})=>{
  await newCustomer(page,'Cliente Inicial')
  const profile=page.url()
  await cta(page,'Registrar')
  await page.getByLabel('Título').fill('Revisão')
  await page.getByLabel('Valor em reais (opcional)').fill('12,45')
  await cta(page,'Salvar atendimento')
  for(const [route,status,label] of [[profile,'progress','Em andamento'],['/app/atendimentos','done','Concluído']]){
   await expect(page.locator('.history-list')).toBeVisible()
   await page.goto(route)
   await cta(page,'Editar')
   await page.getByRole('combobox',{name:'Status'}).selectOption(status)
   await cta(page,'Salvar atendimento')
   await expect(page.locator('dialog')).toBeHidden()
   await page.reload()
   await expect(page.locator('.history-list')).toContainText(label)
   await expect(page.locator('.history-list')).toContainText('12,45')
  }
  await expect(page.locator('.history-list')).toContainText('Cliente Inicial')
 })

 test('nova busca invalida a seleção durante a espera e após falha',async({page})=>{
  await newCustomer(page,'Cliente Um')
  await newCustomer(page,'Cliente Dois')
  await page.goto('/app/atendimentos')
  await cta(page,'Registrar atendimento')
  const picker=page.locator('dialog [name=customer_id]')
  const save=page.getByRole('button',{name:'Salvar atendimento'})
  await picker.selectOption({label:'Cliente Um'})
  await page.getByLabel('Título').fill('Troca de óleo')
  await expect(save).toBeEnabled()
  let release
  const pending=new Promise(resolve=>{release=resolve})
  await page.route('**/rest/v1/rpc/search_customers',async route=>{
   await pending
   await route.fulfill({status:400,json:{code:'QA400',message:'Falha local'}})
  },{times:1})
  await page.getByLabel('Pesquisar cliente').fill('Dois')
  await cta(page,'Buscar cliente')
  try {
   await expect(save).toBeDisabled()
   await expect(picker).toHaveValue('')
  } finally { release() }
  await expect(page.locator('dialog [role=alert]:visible')).toBeVisible()
  await expect(save).toBeDisabled()
  await expect(picker).toHaveValue('')
  await cta(page,'Buscar cliente')
  await picker.selectOption({label:'Cliente Dois'})
  await cta(page,'Salvar atendimento')
  await expect(page.locator('.history-list')).toContainText('Cliente Dois')
  await expect(page.locator('.history-list')).not.toContainText('Cliente Um')
 })

 test('bloqueia perda de precisão em campos personalizados e mantém valores válidos',async({page})=>{
  await page.goto('/app/clientes/novo')
  await page.getByLabel('Nome completo').fill('Cliente Numérico')
  const field=page.getByLabel('Quilometragem')
  for(const raw of ['9007199254740993','0.1234567890123456789']){
   await field.fill(raw)
   await cta(page,'Salvar cliente')
   await expect(page.locator('#customer-editor [role=alert]')).toContainText('Quilometragem')
   await expect(field).toHaveValue(raw)
  }
  await field.fill('12345.6700')
  await cta(page,'Salvar cliente')
  await expect(page.locator('.details')).toContainText(['12345.67'])
  await page.reload()
  await expect(page.getByText('12345.67',{exact:true})).toBeVisible()
 })

 test('mantém a atividade e a data dentro da tela com textos contínuos',async({page})=>{
  await newCustomer(page,'Exemplo'.repeat(11))
  await cta(page,'Registrar')
  await page.getByLabel('Título').fill('Referencia'.repeat(8))
  await cta(page,'Salvar atendimento')
  await expect(page.locator('.history-list')).toBeVisible()
  await page.goto('/app')
  await expect(page.locator('.dashboard-grid time').first()).toBeVisible()
  for(const width of [360,768,1440]){
   await page.setViewportSize({width,height:850})
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
 })

 test('atualizar a página mantém a janela fechada e a paginação',async({page})=>{
  await page.goto('/app/atendimentos?pagina=2&novo=1')
  await cta(page,'Fechar')
  await page.reload()
  await expect(page.getByText('Página 2',{exact:true})).toBeVisible()
  await expect(page.locator('dialog')).toBeHidden()
  await expect(page).toHaveURL(/\/app\/atendimentos\?pagina=2$/)
 })

 test('voltar e avançar restauram a busca sem expor o termo na URL ou no histórico',async({page})=>{
  await newCustomer(page,'Cliente Um')
  await newCustomer(page,'Cliente Dois')
  await page.goto('/app/clientes')
  const list=page.locator('.customer-ref')
  const search=page.getByLabel('Pesquisar')
  for(const term of ['Um','Dois']){
   await search.fill(term)
   await cta(page,'Buscar')
   await expect(list).toHaveCount(1)
   await expect(list).toContainText('Cliente '+term)
   expect(page.url()).not.toContain(term)
   expect(await page.evaluate(()=>JSON.stringify(history.state))).not.toContain(term)
  }
  await page.goBack()
  await expect(list).toContainText('Cliente Um')
  await expect(search).toHaveValue('Um')
  await page.goForward()
  await expect(list).toContainText('Cliente Dois')
  await expect(search).toHaveValue('Dois')
  await list.click()
  await page.locator('.back a').click()
  await expect(search).toHaveValue('Dois')
  await expect(list).toHaveCount(1)
 })
})
