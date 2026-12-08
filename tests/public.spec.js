import { test,expect } from '@playwright/test'

for(const viewport of [{width:1440,height:900},{width:768,height:1024},{width:390,height:844},{width:320,height:740}]) {
 test(`landing sem rolagem horizontal em ${viewport.width}px`,async({page})=>{
  await page.setViewportSize(viewport)
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.goto('/')
  await expect(page.getByRole('heading',{name:'Seus clientes, em um só lugar.'})).toBeVisible()
  await expect(page.getByLabel('Prévia ilustrativa do painel do MeuCliente')).toBeVisible()
  await expect(page.getByText('R$ 9,90',{exact:false}).first()).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width)
  await page.getByText('Posso baixar meus dados?',{exact:true}).click()
  await expect(page.getByText('Você pode exportar os clientes da sua empresa', {exact:false})).toBeVisible()
  await page.getByRole('link',{name:'Termos de uso'}).click()
  await expect(page.getByRole('heading',{name:'Termos de uso'})).toBeVisible()
  expect(errors).toEqual([])
 })
}
test('tema persiste, botão funciona por teclado e foco segue a navegação',async({page})=>{
 await page.emulateMedia({colorScheme:'light'})
 await page.goto('/')
 const toggle=page.getByRole('button',{name:'Alternar tema'})
 await toggle.focus()
 await page.keyboard.press('Enter')
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
 await page.reload()
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
 await page.getByRole('link',{name:'Privacidade',exact:true}).click()
 await expect(page.locator('main')).toBeFocused()
})

test('protege entrada direta no CRM ou informa configuração pendente',async({page})=>{
 await page.goto('/app/clientes')
 const gate=page.getByRole('heading',{name:/Configuração pendente|Entre na sua conta/})
 await expect(gate).toBeVisible()
 await expect(page.getByRole('heading',{name:'Clientes',exact:true})).toHaveCount(0)
})
