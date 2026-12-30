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
test('cabeçalho mantém ações e marca alinhadas, com links confortáveis para toque',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'})
 await page.goto('/')
 await page.evaluate(()=>document.fonts.ready)
 for(const width of [320,360,375,390,768,1440]){
  await page.setViewportSize({width,height:850})
  const brand=await page.locator('.site-header .brand').boundingBox()
  const actions=await page.locator('.header-actions').boundingBox()
  expect(Math.abs(brand.y+brand.height/2-actions.y-actions.height/2)).toBeLessThan(2)
  const links=await page.locator('.header-inner nav a').evaluateAll(items=>items.map(item=>item.offsetHeight))
  expect(links).toHaveLength(4)
  for(const height of links) expect(height).toBeGreaterThanOrEqual(44)
  const fits=await page.locator('.hero-actions').evaluate(e=>e.scrollWidth<=e.clientWidth)
  expect(fits).toBe(true)
 }
})

test('o primeiro clique na pergunta continua válido enquanto a seção aparece',async({page})=>{
 await page.setViewportSize({width:320,height:740})
 await page.emulateMedia({reducedMotion:'no-preference'})
 await page.goto('/')
 const question=page.getByText('Posso baixar meus dados?',{exact:true})
 const point=await question.evaluate(async summary=>{
  await document.fonts.ready
  summary.scrollIntoView({behavior:'instant',block:'center'})
  const rect=summary.getBoundingClientRect()
  // Reproduz o clique no ponto escolhido antes da entrada, sem depender da velocidade da máquina.
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  for(const animation of summary.parentElement.getAnimations()) {
   animation.pause()
   animation.currentTime=0
  }
  return {x:rect.left+rect.width/2,y:rect.top+rect.height/2}
 })
 await page.mouse.click(point.x,point.y)
 await expect(page.getByText('Você pode exportar os clientes da sua empresa',{exact:false})).toBeVisible()
})

test('tema persiste, botão funciona por teclado e foco segue a navegação',async({page})=>{
 await page.emulateMedia({colorScheme:'light'})
 await page.goto('/')
 const toggle=page.getByRole('button',{name:'Alternar tema'})
 await toggle.focus()
 await page.keyboard.press('Enter')
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
 await page.reload()
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
 await page.getByRole('link',{name:'Política de Privacidade',exact:true}).click()
 await expect(page.locator('main')).toBeFocused()
})

test('usa o tema do dispositivo e exibe o rodapé nas páginas principais',async({page})=>{
 await page.emulateMedia({colorScheme:'dark'})
 for(const path of ['/','/termos','/privacidade','/entrar','/cadastro','/recuperar','/confirmar','/redefinir']) {
  await page.goto(path)
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
  const footer=page.getByRole('contentinfo')
  await expect(footer.getByText(/© \d{4} MeuCliente\. Todos os direitos reservados\./)).toBeVisible()
  await expect(footer.getByRole('link',{name:'Termos de uso'})).toHaveAttribute('href','/termos')
  await expect(footer.getByRole('link',{name:'Política de Privacidade'})).toHaveAttribute('href','/privacidade')
  await expect(footer.getByRole('link',{name:'Privacidade e LGPD'})).toHaveAttribute('href','/privacidade')
  const support=footer.getByRole('link',{name:/Falar com o suporte/})
  const email=await support.locator('.footer-email').textContent()
  await expect(support).toHaveAttribute('href',`mailto:${email}`)
 }
})

test('links legais abrem as páginas e o contato leva ao suporte',async({page})=>{
 await page.goto('/')
 const legal=page.getByRole('navigation',{name:'Legal e institucional'})
 await legal.getByRole('link',{name:'Política de Privacidade'}).click()
 await expect(page).toHaveURL(/\/privacidade$/)
 await expect(page.getByRole('heading',{name:'Aviso de privacidade'})).toBeVisible()
 await legal.getByRole('link',{name:'Termos de uso'}).click()
 await expect(page).toHaveURL(/\/termos$/)
 await expect(page.getByRole('heading',{name:'Termos de uso'})).toBeVisible()
 const email=await page.locator('.footer-email').innerText()
 await expect(legal.getByRole('link',{name:'Contato',exact:true})).toHaveAttribute('href',`mailto:${email}`)
})

test('protege entrada direta no CRM ou informa configuração pendente',async({page})=>{
 await page.goto('/app/clientes')
 const gate=page.getByRole('heading',{name:/Configuração pendente|Entre na sua conta/})
 await expect(gate).toBeVisible()
 await expect(page.getByRole('heading',{name:'Clientes',exact:true})).toHaveCount(0)
})

test('anima o hero e revela os recursos em sequência uma única vez',async({page})=>{
 await page.emulateMedia({reducedMotion:'no-preference'})
 await page.setViewportSize({width:1440,height:760})
 await page.goto('/')
 await expect(page.getByLabel('Prévia ilustrativa do painel do MeuCliente')).toHaveClass(/motion-visible/)
 await expect(page.locator('.hero h1')).toHaveCSS('animation-delay','0s')
 await expect(page.locator('.hero-actions')).toHaveCSS('animation-delay','0.06s')
 const features=page.locator('.features')
 const first=features.locator('article').first()
 await expect(first).not.toHaveClass(/motion-visible/)
 await expect(first).toHaveCSS('opacity','1')
 await first.evaluate(card=>{
  card.addEventListener('animationstart',()=>{ card.dataset.starts=String(Number(card.dataset.starts??0)+1) })
 })
 await features.scrollIntoViewIfNeeded()
 await expect(first).toHaveClass(/motion-visible/)
 await expect(first).toHaveCSS('animation-name','reveal-enter')
 await expect(features.locator('article').nth(1)).toHaveCSS('animation-delay','0.045s')
 await expect(first).toHaveAttribute('data-starts','1')
 await page.locator('.hero').scrollIntoViewIfNeeded()
 await features.scrollIntoViewIfNeeded()
 await expect(first).toHaveAttribute('data-starts','1')
})

test('mantém conteúdo acessível sem animação com movimento reduzido',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'})
 await page.goto('/')
 const preview=page.getByLabel('Prévia ilustrativa do painel do MeuCliente')
 await expect(preview).toBeVisible()
 await expect(preview).toHaveCSS('animation-name','none')
 await expect(page.locator('.hero h1')).toHaveCSS('animation-name','none')
 const features=page.locator('.features')
 await features.scrollIntoViewIfNeeded()
 await expect(features.locator('article').first()).toBeVisible()
 await expect(features.locator('article').first()).not.toHaveClass(/motion-visible/)
})

test('olhinho alterna senha por teclado sem alterar a confirmação nem enviar o cadastro',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 await page.goto('/cadastro')
 const password=page.getByLabel('Senha',{exact:true})
 const confirmation=page.getByLabel('Confirme a senha',{exact:true})
 const pending=page.getByRole('heading',{name:'Configuração pendente'})
 await expect(pending.or(password)).toBeVisible()
 test.skip(await pending.isVisible(),'Requer a configuração pública do Supabase para exibir o cadastro.')
 let signups=0
 page.on('request',request=>{if(request.url().includes('/auth/v1/signup'))signups++})
 const field=password.locator('..')
 const eye=field.getByRole('button',{name:'Mostrar senha'})
 await password.fill('senha-ficticia-123')
 await confirmation.fill('confirmacao-ficticia-456')
 await password.focus()
 await page.keyboard.press('Tab')
 await expect(eye).toBeFocused()
 await page.keyboard.press('Space')
 await expect(password).toHaveAttribute('type','text')
 await expect(password).toHaveValue('senha-ficticia-123')
 await expect(confirmation).toHaveAttribute('type','password')
 await expect(confirmation).toHaveValue('confirmacao-ficticia-456')
 const conceal=field.getByRole('button',{name:'Ocultar senha'})
 await expect(conceal).toHaveAttribute('aria-pressed','true')
 await expect(conceal).toBeFocused()
 await page.keyboard.press('Enter')
 await expect(password).toHaveAttribute('type','password')
 await expect(password).toHaveValue('senha-ficticia-123')
 await expect(eye).toHaveAttribute('aria-pressed','false')
 expect(signups).toBe(0)
})

test('reenvio aguarda 60 segundos, bloqueia cliques e preserva a espera após recarregar',async({page})=>{
 await page.clock.install()
 await page.goto('/entrar')
 const resend=page.getByRole('link',{name:'Reenviar confirmação'})
 await expect(page.getByRole('heading',{name:'Configuração pendente'}).or(page.getByLabel('Senha',{exact:true}))).toBeVisible()
 test.skip(await page.getByRole('heading',{name:'Configuração pendente'}).isVisible(),'Requer configuração da URL e da chave pública para simular a API.')
 await resend.click()
 await expect(page).toHaveURL(/\/confirmar$/)
 await expect(page.getByLabel('Senha',{exact:true})).toHaveCount(0)
 let attempts=0
 await page.route('**/auth/v1/resend*',async route=>{
  expect(route.request().postDataJSON()).toMatchObject({
   type:'signup',email:'teste@example.test',code_challenge:expect.any(String)
  })
  expect(new URL(route.request().url()).searchParams.get('redirect_to')).toContain('/confirmar')
  attempts++
  if(attempts===1) await route.fulfill({json:{}})
  else await route.fulfill({status:429,json:{error_code:'over_email_send_rate_limit',message:'For security purposes, you can only request this after 17 seconds.'}})
 })
 await page.getByLabel('E-mail').fill('teste@example.test')
 const submit=page.getByRole('button',{name:'Reenviar confirmação'})
 await submit.click()
 await expect(page.getByRole('status').filter({hasText:'você receberá um novo link'})).toBeVisible()
 await expect(submit).toBeDisabled()
 await page.locator('#auth-form').evaluate(form=>form.requestSubmit())
 expect(attempts).toBe(1)
 await page.reload()
 await expect(submit).toBeDisabled()
 await expect(page.getByText(/Você pode solicitar outro e-mail em \d+ s/)).toBeVisible()
 await page.clock.fastForward(61_000)
 await expect(submit).toBeEnabled()
 await page.getByLabel('E-mail').fill('teste@example.test')
 await submit.click()
 await expect(page.locator('[data-email-status]')).toHaveText(/Aguarde (16|17) s para solicitar outro e-mail/)
 await expect(submit).toBeDisabled()
 expect(attempts).toBe(2)
})

test('reenvios em duas abas compartilham o bloqueio e falha não inicia espera',async({page,context})=>{
 await page.goto('/confirmar')
 test.skip(await page.getByRole('heading',{name:'Configuração pendente'}).isVisible(),'Requer configuração pública simulada.')
 const other=await context.newPage()
 await other.goto('/confirmar')
 let attempts=0
 let release
 const pending=new Promise(resolve=>{release=resolve})
 await context.route('**/auth/v1/resend*',async route=>{
  attempts++
  if(attempts===1) await pending
  await route.fulfill(attempts===1?{status:500,json:{error_code:'unexpected_failure',message:'SMTP indisponível'}}:{json:{}})
 })
 for(const tab of [page,other]) await tab.getByLabel('E-mail').fill('teste@example.test')
 await page.getByRole('button',{name:'Reenviar confirmação'}).click()
 await expect.poll(()=>attempts).toBe(1)
 try {
  await other.getByRole('button',{name:'Reenviar confirmação'}).click()
  await expect(other.getByRole('alert')).toHaveText('Já há uma solicitação em andamento em outra aba.')
  expect(attempts).toBe(1)
 } finally { release() }
 await expect(page.getByRole('alert')).toHaveText('Não foi possível concluir a operação. Tente novamente.')
 await expect(page.getByRole('button',{name:'Reenviar confirmação'})).toBeEnabled()
 await page.getByRole('button',{name:'Reenviar confirmação'}).click()
 await expect(other.getByRole('button',{name:'Reenviar confirmação'})).toBeDisabled()
 expect(attempts).toBe(2)
})

test('prévia organiza os contatos em sequência e o movimento não altera a área dos links',async({page})=>{
 await page.emulateMedia({reducedMotion:'no-preference'})
 await page.setViewportSize({width:1440,height:900})
 await page.goto('/')
 await page.locator('.preview.motion-visible').waitFor()
 const timings=await page.locator('.preview-row').evaluateAll(rows=>rows.map(row=>{
  const css=getComputedStyle(row)
  return [css.animationName,parseFloat(css.animationDelay),parseFloat(css.animationDuration)]
 }))
 expect(timings).toHaveLength(3)
 for(const [i,[name,delay,duration]] of timings.entries()) {
  expect(name).toBe('reveal-enter')
  expect(duration).toBeLessThanOrEqual(.4)
  if(i) expect(delay).toBeGreaterThan(timings[i-1][1])
 }
 const link=page.getByRole('link',{name:'Começar',exact:true})
 const before=await link.boundingBox()
 await link.hover()
 await expect.poll(()=>link.locator('svg').evaluate(svg=>getComputedStyle(svg).transform)).not.toBe('none')
 expect(await link.boundingBox()).toEqual(before)
})

test('preferência por menos movimento desativa entrada, hover animado e transição de tema',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce',colorScheme:'light'})
 await page.goto('/')
 await page.locator('.motion-emphasis').hover()
 await page.getByRole('button',{name:'Alternar tema'}).click()
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
 await page.locator('.features article').last().hover()
 expect(await page.evaluate(()=>document.getAnimations().length)).toBe(0)
 await expect(page.locator('.motion-pending')).toHaveCount(0)
})

test('sem APIs de movimento a navegação, as seções e o tema continuam disponíveis',async({page})=>{
 await page.addInitScript(()=>{
  delete window.IntersectionObserver
  Object.defineProperty(document,'startViewTransition',{value:undefined})
 })
 await page.emulateMedia({reducedMotion:'no-preference',colorScheme:'light'})
 await page.goto('/')
 await page.getByRole('button',{name:'Alternar tema'}).click()
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
 await page.getByRole('link',{name:'Conhecer recursos'}).click()
 await expect(page.locator('.features article').last()).toHaveCSS('opacity','1')
 await expect(page.locator('.motion-pending')).toHaveCount(0)
})

test('páginas públicas abrem sem o SDK e o acesso à conta carrega sob demanda',async({page})=>{
 const scripts=[]
 page.on('request',request=>{
  if(request.resourceType()==='script') scripts.push(new URL(request.url()).pathname)
 })
 await page.goto('/')
 const loadAccount=()=>scripts.some(path=>/\/(account|supabase)(?:-[^/]+)?\.js$/.test(path))
 await expect(page.locator('.hero')).toBeVisible()
 await page.getByRole('link',{name:'Termos de uso'}).click()
 await expect(page).toHaveTitle('Termos de uso — MeuCliente')
 expect(loadAccount()).toBe(false)
 await page.goBack()
 await page.getByRole('link',{name:'Entrar',exact:true}).click()
 await expect(page.getByRole('heading',{name:/Entre na sua conta|Configuração pendente/})).toBeVisible()
 expect(loadAccount()).toBe(true)
 await expect(page.locator('main')).toBeFocused()
 await page.goBack()
 await expect(page.locator('.hero')).toBeVisible()
 await expect(page).toHaveTitle('MeuCliente — CRM para pequenos negócios')
})

test('voltar durante o download da conta mantém a página pública',async({page})=>{
 // A interceptação do Playwright precisa controlar a resposta, sem o cache do PWA.
 await page.addInitScript(()=>{delete Navigator.prototype.serviceWorker})
 let resume
 const pending=new Promise(resolve=>{ resume=resolve })
 const accountRequested=Promise.withResolvers()
 await page.route(/\/account(?:-[^/]+)?\.js(?:\?.*)?$/,async route=>{
  const response=await route.fetch()
  accountRequested.resolve()
  await pending
  await route.fulfill({response})
 })
 await page.goto('/')
 await page.getByRole('link',{name:'Criar conta',exact:true}).first().click()
 await expect(page.locator('.skeleton')).toBeVisible()
 await accountRequested.promise
 await page.goBack()
 await expect(page.locator('.hero')).toBeVisible()
 const loaded=page.waitForResponse(/\/account(?:-[^/]+)?\.js(?:\?.*)?$/)
 resume()
 await loaded
 await page.waitForLoadState('networkidle')
 await expect(page.locator('.hero')).toBeVisible()
 await expect(page).toHaveURL('/')
})

test('falha de download oferece nova tentativa sem expor o endereço do módulo',async({page})=>{
 await page.route(/\/account(?:-[^/]+)?\.js(?:\?.*)?$/,route=>route.abort(),{times:1})
 await page.goto('/entrar')
 await expect(page.locator('.error-panel')).toContainText('Confira sua conexão')
 await expect(page.locator('.error-panel')).not.toContainText('.js')
 await page.getByRole('button',{name:'Tentar novamente'}).click()
 await expect(page.getByRole('heading',{name:/Entre na sua conta|Configuração pendente/})).toBeVisible()
})

test('Hover suave com mouse, sem elevação por toque ou movimento reduzido',async({browser})=>{
 for(const hasTouch of [false,true]){
  const page=await browser.newPage({hasTouch,viewport:{width:hasTouch?360:1440,height:800}})
  try{
   await page.goto('http://127.0.0.1:4173/')
   const button=page.locator('.hero-actions .primary')
   await button.hover()
   const style=()=>button.evaluate(el=>{
    const s=getComputedStyle(el)
    return [s.transitionProperty,s.transitionDuration,new DOMMatrix(s.transform).m42]
   })
   if(!hasTouch){
    await expect.poll(style).toEqual(['transform','0.27s',0])
    await expect.poll(()=>button.locator('svg').evaluate(s=>new DOMMatrix(getComputedStyle(s).transform).m41)).toBe(3)
   }
   else{
    await expect(button).toBeVisible()
    expect((await style())[2]).toBe(0)
    await button.tap()
    await expect(page).toHaveURL(/cadastro/)
   }
   if(!hasTouch){
    await page.emulateMedia({reducedMotion:'reduce'})
    await expect.poll(style).toEqual(['none','0s',0])
   }
  }finally{await page.close()}
 }
})

test('preços e limites mensais da comparação correspondem aos três cards',async({page})=>{
 await page.goto('/')
 const pricing=page.locator('#precos')
 await expect(pricing.locator('.price-card')).toHaveCount(3)
 await pricing.getByText('Comparar os planos').click()
 const table=pricing.getByRole('table')
 await expect(table.getByRole('row').first()).toContainText('IndividualProfissionalEmpresarial')
 await expect(table.getByRole('row').nth(1).locator('td')).toHaveText(['1','3','5'])
 await expect(table.getByRole('row').nth(2).locator('td')).toHaveText(['300','750','1.500'])
 for(const [label,values] of [
  ['Novos orçamentos por mês',['30','100','Sem cota mensal']],
  ['Novos links de aprovação por mês',['10','50','Sem cota mensal']],
  ['Fotos por orçamento',['3','5','5']],
  ['Custos e lucro',['Não','Sim','Sim']]
 ])await expect(table.getByRole('row').filter({hasText:label}).locator('td')).toHaveText(values)
 for(const width of [320,360,768,840,1440]){
  await page.setViewportSize({width,height:800})
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
 }
})
for(const [name,id,price,clients] of [['Individual','individual','9,90','300'],['Profissional','professional','14,90','750'],['Empresarial','business','19,90','1.500']]){
 test('seleciona '+name+' sem iniciar cobrança',async({page})=>{
  let payments=0
  page.on('request',r=>{if(r.url().includes('/pagamentos/'))payments++})
  await page.goto('/')
  const card=page.locator('#precos article').filter({has:page.getByRole('heading',{name,exact:true})})
  await expect(card.locator('.price')).toHaveText('R$ '+price+'/mês')
  await expect(card).toContainText(clients+' clientes ativos')
  await card.getByRole('link',{name:'Escolher '+name}).click()
  await expect(page).toHaveURL('/cadastro?plano='+id)
  expect(await page.evaluate(()=>sessionStorage.getItem('meucliente.plan'))).toBe(id)
  expect(payments).toBe(0)
 })
}
