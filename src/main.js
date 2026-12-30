import './pwa.js'
import './styles/main.css'
import './styles/landing-motion.css'
import { logo,icon,link,themeButton,skeleton,empty,toast,togglePassword } from './components/ui.js'
import { siteFooter } from './components/site-footer.js'
import { landing,legal } from './pages/landing.js'
import { observeReveals } from './components/reveal.js'
import { escape as e,canAccessPrivate,initials } from './utils/data.js'

const root=document.querySelector('#app')
const homeTitle=document.title
const media=matchMedia('(prefers-color-scheme: dark)')
const authRoutes=['/entrar','/cadastro','/confirmar','/recuperar','/redefinir']
const nav=[
 ['/app','Visão geral','layout-dashboard'],['/app/clientes','Clientes','users-round'],
 ['/app/orcamentos','Orçamentos','file-text'],
 ['/app/atendimentos','Atendimentos','calendar-days'],['/app/configuracoes','Configurações','settings']
]
const uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const customerRoute=new RegExp('^/app/clientes/('+uuid+')(/editar)?$','i')
let revealObserver
let accountPages
let customerPages
let session=null
let current={org:null,profile:null}
let recovery=false
let renderId=0
let accountId=0
let renderedLocation
let themePreference='system'

function setTheme(value,animate=Boolean(value)) {
 if(value) themePreference=value
 try {
  if(value) localStorage.setItem('meucliente.theme',value)
  else themePreference=localStorage.getItem('meucliente.theme')??'system'
 } catch { /* Keep the preference for this page when storage is restricted. */ }
 const dark=themePreference==='dark'||(themePreference==='system'&&media.matches)
 const html=document.documentElement
 const theme=dark?'dark':'light'
 const apply=()=>{
  html.dataset.theme=theme
  document.querySelector('meta[name="theme-color"]').content=dark?'#131424':'#f7f8fc'
  document.querySelectorAll('[data-theme-toggle]').forEach(button=>{
   button.innerHTML=icon(dark?'sun':'moon',19)
   button.setAttribute('aria-pressed',String(dark))
   button.title=dark?'Usar tema claro':'Usar tema escuro'
  })
 }
 if(animate&&html.dataset.theme!==theme&&document.startViewTransition&&!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  document.startViewTransition(apply)
 } else apply()
 return themePreference
}
media.addEventListener('change',()=>setTheme(undefined,true))
setTheme()

function setRecovery(value) {
 recovery=value
 sessionStorage.setItem('meucliente.recovery',value?'1':'0')
}
function clearSessionView() {
 ++accountId
 ++renderId
 session=null
 current={org:null,profile:null}
 setRecovery(false)
 customerPages?.clearCustomerSearch()
 if(root.classList.contains('workspace')) {
  document.querySelector('#dialog').close()
  root.innerHTML=skeleton()
 }
}
async function refresh() {
 const id=++accountId
 const {supabase,rows,account}=accountPages
 const next=supabase ? (await rows(supabase.auth.getSession())).session : null
 const state=next&&!recovery?await account(next.user):{org:null,profile:null}
 if(id===accountId) {
  session=next
  current=state
  if(!next&&recovery) setRecovery(false)
 }
}
function locationKey() {
 return location.pathname+location.search+'#'+(history.state?.customerSearch??'')
}
function go(path,{replace=false,state}={}) {
 const target=new URL(path,location.origin)
 if(target.origin!==location.origin) return
 // A pesquisa acompanha a paginação e a volta do perfil até uma nova busca.
 const withinCustomers=target.pathname==='/app/clientes'||target.pathname.startsWith('/app/clientes/')
 const nextState=state??(withinCustomers&&history.state?.customerSearch?{customerSearch:history.state.customerSearch}:{})
 const dialog=document.querySelector('#dialog')
 if(dialog.open) dialog.close()
 history[replace?'replaceState':'pushState'](nextState,'',target.pathname+target.search+target.hash)
 window.scrollTo(0,0)
 return navigate(true)
}
function context() {
 const query=new URLSearchParams(location.search)
 function consumeQuery(key) {
  query.delete(key)
  const url=new URL(location.href)
  url.searchParams.delete(key)
  history.replaceState(history.state,'',url)
  renderedLocation=locationKey()
 }
 return {...current,session,query,consumeQuery,go,reload:()=>render(),refresh,setRecovery,theme:setTheme}
}
function shell(ctx,path) {
 const links=nav.map(([href,label,name])=>{
  const active=href==='/app'?path===href:path.startsWith(href)
  return `<a href="${href}" aria-label="${label}" data-route class="app-nav-link ${active?'active':''}" ${active?'aria-current="page"':''}>${icon(name,19)}<span>${label}</span><span class="compact-nav" aria-hidden="true">${({'Visão geral':'Início',Orçamentos:'Orçamentos',Atendimentos:'Atend.',Configurações:'Ajustes'})[label]||label}</span></a>`
 }).join('')
 return `<div class="app-shell"><aside class="sidebar">${logo('/app')}<span class="sidebar-label">ESPAÇO DE TRABALHO</span><nav aria-label="Menu do CRM">${links}</nav><div class="sidebar-account"><span class="avatar">${e(initials(ctx.org.name))}</span><div><strong>${e(ctx.org.name)}</strong><small>${e(ctx.org.segment)}</small></div></div></aside><div class="app-body"><header class="app-topbar"><div class="mobile-brand">${logo('/app')}</div><span class="app-crumb">Meu espaço <span>/</span> ${nav.find(([href])=>href===path||href!=='/app'&&path.startsWith(href))?.[1]??'CRM'}</span><div class="actions">${themeButton()}<button type="button" class="icon-button logout" data-logout aria-label="Sair da conta" title="Sair da conta">${icon('log-out',19)}</button></div></header><main id="principal" class="app-content" tabindex="-1">${skeleton()}</main></div></div>`
}
// O título identifica a tela sem gravar nomes de pessoas no histórico.
function pageTitle(path) {
 if(path.startsWith('/app/admin'))return 'Administração · MeuCliente'
 if(path==='/') return homeTitle
 const customer=path.match(customerRoute)
 const label=path==='/app/clientes/novo'?'Novo cliente':
  customer?.[2]?'Editar cliente':
  customer?'Perfil do cliente':
  nav.find(([href])=>path===href)?.[1]??root.querySelector('main h1')?.textContent
 return label?label+' — MeuCliente':homeTitle
}
function problem(message,reload=false) {
 return `<div class="panel error-panel">${empty('Algo deu errado',e(message),'circle-alert')}<button class="button secondary" data-retry="${reload?'reload':'refresh'}" type="button">Tentar novamente</button></div>`
}
function moduleProblem() {
 // O navegador pode guardar a falha de um import até o próximo carregamento.
 return problem('Não foi possível carregar a página. Confira sua conexão e tente novamente.',true)
}
async function render(focus=false) {
 revealObserver?.disconnect()
 const id=++renderId
 renderedLocation=locationKey()
 const path=location.pathname.replace(/\/$/,'')||'/'
 const privatePath=path==='/app'||path.startsWith('/app/')
 const ctx=context()
 const {supabase,authPage,bindAuth,pending,onboarding,bindOnboarding,dashboard}=accountPages??{}
 root.classList.toggle('workspace',privatePath&&Boolean(ctx.org))
 let bind
 if(path==='/cadastro'&&['individual','professional','business'].includes(ctx.query.get('plano'))){
  sessionStorage.setItem('meucliente.plan',ctx.query.get('plano'))
 }
 if(path==='/app'&&ctx.org&&sessionStorage.getItem('meucliente.plan')){
  return go('/app/configuracoes',{replace:true})
 }
 if(path==='/') {
  root.innerHTML=landing()
 }
 else if(['/privacidade','/termos'].includes(path)) root.innerHTML=legal(path)
 else if(!supabase&&(privatePath||authRoutes.includes(path)||path==='/onboarding')) root.innerHTML=pending()
 else if(authRoutes.includes(path)) {
  if(recovery&&path!=='/redefinir') return go('/redefinir',{replace:true})
  if(session&&!recovery&&path!=='/redefinir') return go('/app',{replace:true})
  root.innerHTML=authPage(path,recovery)
  bind=()=>bindAuth(path,ctx)
 } else if(path==='/onboarding'||privatePath) {
  if(recovery) return go('/redefinir',{replace:true})
  if(!canAccessPrivate(supabase,session,recovery)) return go('/entrar',{replace:true})
  if(!ctx.org && privatePath) return go('/onboarding',{replace:true})
  if(ctx.org && path==='/onboarding') return go('/app',{replace:true})
  if(path==='/onboarding') {
   if(ctx.suspended){
    root.innerHTML='<main id="principal" class="panel"><h1>Acesso à equipe suspenso</h1><p>Peça ao proprietário que verifique a assinatura da empresa.</p><button class="button secondary" data-logout>Sair da conta</button></main>'
    return
   }
   root.innerHTML=onboarding(session)
   bind=()=>bindOnboarding(ctx)
  } else {
   root.innerHTML=shell(ctx,path)
   setTheme()
   const main=root.querySelector('main')
   const customer=path.match(customerRoute)
   let page
   let moduleReady=false
   const adminRoute=/^\/app\/admin(?:\/|$)/.test(path)
   try {
    const {rows}=accountPages
    const access=adminRoute?null:await rows(supabase.rpc('access_state',{org:ctx.org.id}))
    if(id!==renderId)return
    const locked=['blocked','scheduled','cancelled','deleted'].includes(access?.status)
    if(adminRoute){
     if(await rows(supabase.rpc('is_super_admin'))!==true){
      main.innerHTML=problem('Acesso restrito ao administrador do MeuCliente.')
      return
     }
     page=await import('./pages/admin.js')
    }else if(locked)page=await import('./pages/settings.js')
    else if(path==='/app/clientes'||path==='/app/clientes/novo'||customer) {
     customerPages??=await import('./pages/customers.js')
    } else if(path==='/app/atendimentos') page=await import('./pages/interactions.js')
    else if(path==='/app/orcamentos') page=await import('./quotes/page.js')
    else if(path==='/app/configuracoes') page=await import('./pages/settings.js')
    moduleReady=true
    if(id!==renderId) return
    let html
    if(adminRoute||locked){
     const result=adminRoute?await page.admin(ctx,path):await page.restricted(ctx,access)
     html=result.html
     bind=result.bind
    }
    else if(!ctx.crm&&(path==='/app/clientes/novo'||path.endsWith('/editar')))return go('/app/clientes',{replace:true})
    else if(path==='/app') html=await dashboard(ctx)
    else if(path==='/app/clientes') { html=await customerPages.customers(ctx); bind=()=>customerPages.bindCustomers(ctx) }
    else if(path==='/app/clientes/novo'||customer?.[2]) {
     const customerId=customer?.[1]??null
     const result=await customerPages.customerEditor(ctx,customerId)
     html=result.html;bind=()=>customerPages.bindCustomerEditor(ctx,customerId,result)
    } else if(customer) {
     const result=await customerPages.customerProfile(ctx,customer[1])
     html=result.html;bind=()=>customerPages.bindCustomerProfile(ctx,result)
    } else if(path==='/app/atendimentos') {
     const result=await page.interactions(ctx)
     html=result.html;bind=()=>page.bindHistory(ctx,result.list)
    } else if(path==='/app/orcamentos') {
     const result=await page.quotes(ctx)
     html=result.html;bind=result.bind
    } else if(path==='/app/configuracoes') {
     const result=await page.settings(ctx)
     html=result.html;bind=()=>page.bindSettings(ctx,result)
    } else html=notFound('/app')
    if(id!==renderId) return
    const warning=access?.status==='grace'?'<p class="panel" role="alert">Sua mensalidade venceu. Você tem 3 dias após o vencimento para renovar antes do bloqueio. '+link('/app/configuracoes?planos=1','Renovar plano','text-link')+'</p>':''
    main.innerHTML=warning+html
   } catch(error) {
    if(id!==renderId) return
    main.innerHTML=moduleReady?problem(error.message):moduleProblem()
   }
  }
 } else root.innerHTML=`<main id="principal" class="legal">${notFound('/')}</main>`
 document.title=pageTitle(path)
 const footerTarget=root.querySelector('.app-body')??root
 footerTarget.insertAdjacentHTML('beforeend',siteFooter())
 revealObserver=observeReveals(root)
 bind?.()
 if(path==='/app/configuracoes')sessionStorage.removeItem('meucliente.plan')
 if(privatePath&&ctx.org){
  if(ctx.org.owner_id!==ctx.session.user.id)root.querySelectorAll('[data-delete-tag],[data-delete-interaction],#delete-customer').forEach(el=>el.remove())
  if(!ctx.crm)root.querySelectorAll('a[href="/app/clientes/novo"],a[href$="/editar"],a[href*="atendimentos?novo"],[data-new-interaction],[data-edit-interaction],[data-delete-interaction],#archive-customer,#delete-customer').forEach(el=>el.remove())
  if(!ctx.quotes)root.querySelectorAll('a[href*="/app/orcamentos?new"]').forEach(el=>el.remove())
  if(!ctx.writable&&path!=='/app/configuracoes'&&!root.querySelector('#access-limit,#mc-admin')){
   root.querySelector('.app-content')?.insertAdjacentHTML('afterbegin','<p class="panel">Acesso para consulta. '+link('/app/configuracoes','Escolher ou renovar plano','text-link')+'</p>')
  }
 }
 setTheme()
 if(focus) {
  const main=root.querySelector('main')
  main?.setAttribute('tabindex','-1')
  if(!document.querySelector('#dialog').open) main?.focus({preventScroll:true})
 }
}
function notFound(back) {
 return `<section class="panel error-panel"><h1>Página indisponível</h1>${link(back,'Voltar ao início','button secondary')}</section>`
}
root.addEventListener('mousedown',event=>{
 if(event.target.closest('[data-toggle-password]')) event.preventDefault()
})
root.addEventListener('click',async event=>{
 const anchor=event.target.closest('a[data-route]')
 if(anchor&&event.button===0&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey) {event.preventDefault();go(anchor.href)}
 const passwordToggle=event.target.closest('[data-toggle-password]')
 if(passwordToggle) togglePassword(passwordToggle)
 if(event.target.closest('[data-theme-toggle]')) {
  const preference=setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark')
  const selector=root.querySelector('#theme-choice select')
  if(selector) selector.value=preference
 }
 const retry=event.target.closest('[data-retry]')
 if(retry) {
  if(retry.dataset.retry==='reload') location.reload()
  else start()
 }
 const logout=event.target.closest('[data-logout]')
 if(logout) {
  const {supabase,rows}=accountPages
  logout.disabled=true
  try {
   await rows(supabase.auth.signOut({scope:'local'}))
   clearSessionView()
   go('/entrar',{replace:true})
  } catch(error){toast(error.message);logout.disabled=false}
 }
})
window.addEventListener('popstate',()=>{
 if(location.pathname.replace(/\/$/,'')==='/proposta')return
 if(renderedLocation!==locationKey()) {
  document.querySelector('#dialog').close()
  navigate(true)
 }
})

async function processAuthLink({supabase,rows}) {
 if(!supabase) return
 const url=new URL(location.href)
 const token=url.searchParams.get('token_hash')
 const code=url.searchParams.get('code')
 const type=url.searchParams.get('type')
 if(!['/confirmar','/redefinir'].includes(url.pathname)||(!token&&!code&&!url.searchParams.has('error'))) return
 history.replaceState({},'',url.pathname)
 try {
  if(url.searchParams.has('error')) throw new Error('O link expirou. Solicite um novo e-mail.')
  const recovering=url.pathname==='/redefinir'
  const expected=recovering?'recovery':'email'
  if(token) {
   if(type!==expected) throw new Error('O link recebido é inválido.')
   await rows(supabase.auth.verifyOtp({token_hash:token,type:expected}))
  } else await rows(supabase.auth.exchangeCodeForSession(code))
  setRecovery(recovering)
  if(!recovering) {
   history.replaceState({},'','/app')
   toast('E-mail confirmado.')
  }
 } catch(error) { toast(error.message) }
}

async function start(focus=false) {
 try {
  await refresh()
  await render(focus)
 } catch(error) {
  root.innerHTML=`<main id="principal" class="legal">${problem(error.message)}</main>`
 }
}
async function navigate(focus=false) {
 const path=location.pathname.replace(/\/$/,'')||'/'
 if(accountPages||['/','/termos','/privacidade'].includes(path)) return render(focus)
 // O SDK e o CRM ficam fora do carregamento da apresentação e das páginas legais.
 const id=++renderId
 renderedLocation=locationKey()
 root.innerHTML=`<main id="principal" class="legal">${skeleton()}</main>`
 try {
  const pages=await import('./pages/account.js')
  if(id!==renderId) return
  accountPages=pages
 } catch {
  if(id===renderId) root.innerHTML=`<main id="principal" class="legal">${moduleProblem()}</main>`
  return
 }
 const {supabase}=accountPages
 if(!supabase) return start(focus)
 recovery=sessionStorage.getItem('meucliente.recovery')==='1'
 await processAuthLink(accountPages)
 await start(focus)
 supabase.auth.onAuthStateChange((event,next)=>{
  if(event==='SIGNED_OUT'){
   clearSessionView()
   if(/^\/(app(?:\/|$)|onboarding)/.test(location.pathname)) setTimeout(()=>render(),0)
  }
  if(next&&session) {
   if(session.user.id===next.user.id) session=next
   else {
    clearSessionView()
    setTimeout(()=>start(),0)
   }
  }
 })
}
if(location.pathname.replace(/\/$/,'')==='/proposta'){
 const {proposal}=await import('./quotes/view.js')
 await proposal(root)
}else await navigate()
