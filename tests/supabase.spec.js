import { randomUUID } from 'node:crypto'
import { test,expect } from '@playwright/test'

const enabled=process.env.MEUCLIENTE_TEST_SUPABASE==='1'
test.skip(!enabled,'Requer Supabase CLI local com e-mail de confirmação e Mailpit.')
const inbox='http://127.0.0.1:54324'
const email='qa-'+randomUUID()+'@example.test'
const password='MeuCliente!Teste'+randomUUID()
const newPassword='MeuCliente!Nova'+randomUUID()

async function emailLink(request,kind) {
 let found
 await expect.poll(async()=>{
  const response=await request.get(inbox+'/api/v1/search',{params:{query:'to:'+email}})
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
 await page.getByLabel('Segmento',{exact:true}).selectOption('Barbearia')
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
 await page.getByRole('link',{name:'Configurações',exact:true}).click()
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
