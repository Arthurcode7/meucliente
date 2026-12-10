import '@fontsource-variable/manrope'
import '@fontsource-variable/inter'
import './styles/main.css'
import './styles/landing-motion.css'
import { logo,icon,link,themeButton,skeleton,empty,toast } from './components/ui.js'
import { siteFooter } from './components/site-footer.js'
import { landing,legal,observeLandingMotion } from './pages/landing.js'
import { authPage,bindAuth,pending,onboarding,bindOnboarding } from './pages/auth.js'
import { dashboard } from './pages/dashboard.js'
import { customers,bindCustomers,clearCustomerSearch,customerEditor,bindCustomerEditor,customerProfile,bindCustomerProfile } from './pages/customers.js'
import { interactions,bindHistory } from './pages/interactions.js'
import { settings,bindSettings } from './pages/settings.js'
import { supabase,account,rows } from './services/supabase.js'
import { escape as e,canAccessPrivate,initials } from './utils/data.js'

const root=document.querySelector('#app')
const media=matchMedia('(prefers-color-scheme: dark)')
const authRoutes=['/entrar','/cadastro','/confirmar','/recuperar','/redefinir']
const nav=[
 ['/app','Visão geral','layout-dashboard'],['/app/clientes','Clientes','users-round'],
 ['/app/atendimentos','Atendimentos','calendar-days'],['/app/configuracoes','Configurações','settings']
]
const uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const customerRoute=new RegExp('^/app/clientes/('+uuid+')(/editar)?$','i')
let landingObserver
let session=null
let current={org:null,profile:null}
let recovery=false
let renderId=0
let accountId=0
let renderedLocation
let themeTransition
let themePreference='system'

function setTheme(value) {
 if(value) themePreference=value
 try {
  if(value) localStorage.setItem('meucliente.theme',value)
  else themePreference=localStorage.getItem('meucliente.theme')??'system'
 } catch { /* Keep the preference for this page when storage is restricted. */ }
 const dark=themePreference==='dark'||(themePreference==='system'&&media.matches)
 const html=document.documentElement
 const theme=dark?'dark':'light'
 if(html.dataset.theme && html.dataset.theme!==theme && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  html.classList.add('theme-transition')
  clearTimeout(themeTransition)
  themeTransition=setTimeout(()=>html.classList.remove('theme-transition'),300)
 }
 html.dataset.theme=theme
 document.querySelector('meta[name="theme-color"]').content=dark?'#131424':'#f7f8fc'
 document.querySelectorAll('[data-theme-toggle]').forEach(button=>{
  button.innerHTML=icon(dark?'sun':'moon',19)
  button.setAttribute('aria-pressed',String(dark))
  button.title=dark?'Usar tema claro':'Usar tema escuro'
 })
 return themePreference
}
media.addEventListener('change',()=>setTheme())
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
 clearCustomerSearch()
 if(root.classList.contains('workspace')) {
  document.querySelector('#dialog').close()
  root.innerHTML=skeleton()
 }
}
async function refresh() {
 const id=++accountId
 const next=supabase ? (await rows(supabase.auth.getSession())).session : null
 const state=next&&!recovery?await account(next.user):{org:null,profile:null}
 if(id===accountId) {
  session=next
  current=state
  if(!next&&recovery) setRecovery(false)
 }
}
function go(path,{replace=false}={}) {
 const target=new URL(path,location.origin)
 if(target.origin!==location.origin) return
 const dialog=document.querySelector('#dialog')
 if(dialog.open) dialog.close()
 history[replace?'replaceState':'pushState']({},'',target.pathname+target.search+target.hash)
 window.scrollTo(0,0)
 return render(true)
}
function context() {
 return {...current,session,query:new URLSearchParams(location.search),go,reload:()=>render(),refresh,setRecovery,theme:setTheme}
}
function shell(ctx,path) {
 const links=nav.map(([href,label,name])=>{
  const active=href==='/app'?path===href:path.startsWith(href)
  return `<a href="${href}" data-route class="app-nav-link ${active?'active':''}" ${active?'aria-current="page"':''}>${icon(name,19)}<span>${label}</span></a>`
 }).join('')
 return `<div class="app-shell"><aside class="sidebar">${logo('/app')}<span class="sidebar-label">ESPAÇO DE TRABALHO</span><nav aria-label="Menu do CRM">${links}</nav><div class="sidebar-account"><span class="avatar">${e(initials(ctx.org.name))}</span><div><strong>${e(ctx.org.name)}</strong><small>${e(ctx.org.segment)}</small></div></div></aside><div class="app-body"><header class="app-topbar"><div class="mobile-brand">${logo('/app')}</div><span class="app-crumb">Meu espaço <span>/</span> ${nav.find(([href])=>href===path||href!=='/app'&&path.startsWith(href))?.[1]??'CRM'}</span><div class="actions">${themeButton()}<button type="button" class="icon-button logout" data-logout aria-label="Sair da conta" title="Sair da conta">${icon('log-out',19)}</button></div></header><main id="principal" class="app-content" tabindex="-1">${skeleton()}</main></div></div>`
}
function problem(message) {
 return `<div class="panel error-panel">${empty('Algo deu errado',e(message),'circle-alert')}<button class="button secondary" data-retry type="button">Tentar novamente</button></div>`
}
async function render(focus=false) {
 landingObserver?.disconnect()
 const id=++renderId
 renderedLocation=location.pathname+location.search
 const path=location.pathname.replace(/\/$/,'')||'/'
 const privatePath=path==='/app'||path.startsWith('/app/')
 const ctx=context()
 root.classList.toggle('workspace',privatePath&&Boolean(ctx.org))
 let bind
 if(path==='/') {
  root.innerHTML=landing()
  landingObserver=observeLandingMotion(root)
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
   root.innerHTML=onboarding(session)
   bind=()=>bindOnboarding(ctx)
  } else {
   root.innerHTML=shell(ctx,path)
   setTheme()
   const main=root.querySelector('main')
   try {
    let html
    const customer=path.match(customerRoute)
    if(path==='/app') html=await dashboard(ctx)
    else if(path==='/app/clientes') { html=await customers(ctx); bind=()=>bindCustomers(ctx) }
    else if(path==='/app/clientes/novo'||customer?.[2]) {
     const customerId=customer?.[1]??null
     const result=await customerEditor(ctx,customerId)
     html=result.html;bind=()=>bindCustomerEditor(ctx,customerId,result)
    } else if(customer) {
     const result=await customerProfile(ctx,customer[1])
     html=result.html;bind=()=>bindCustomerProfile(ctx,result)
    } else if(path==='/app/atendimentos') {
     const result=await interactions(ctx)
     html=result.html;bind=()=>bindHistory(ctx,result.list)
    } else if(path==='/app/configuracoes') {
     const result=await settings(ctx)
     html=result.html;bind=()=>bindSettings(ctx,result)
    } else html=notFound('/app')
    if(id!==renderId) return
    main.innerHTML=html
   } catch(error) {
    if(id!==renderId) return
    main.innerHTML=problem(error.message)
   }
  }
 } else root.innerHTML=`<main id="principal" class="legal">${notFound('/')}</main>`
 const footerTarget=root.querySelector('.app-body')??root
 footerTarget.insertAdjacentHTML('beforeend',siteFooter())
 bind?.()
 setTheme()
 const main=root.querySelector('main')
 main?.setAttribute('tabindex','-1')
 if(focus&&!document.querySelector('#dialog').open) main?.focus({preventScroll:true})
}
function notFound(back) {
 return `<section class="panel error-panel"><h1>Página indisponível</h1>${link(back,'Voltar ao início','button secondary')}</section>`
}
root.addEventListener('click',async event=>{
 const anchor=event.target.closest('a[data-route]')
 if(anchor&&event.button===0&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey) {event.preventDefault();go(anchor.href)}
 if(event.target.closest('[data-theme-toggle]')) {
  setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark')
  const selector=root.querySelector('#theme-choice select')
  if(selector) selector.value=setTheme()
 }
 if(event.target.closest('[data-retry]')) start()
 const logout=event.target.closest('[data-logout]')
 if(logout) {
  logout.disabled=true
  try {
   await rows(supabase.auth.signOut({scope:'local'}))
   clearSessionView()
   go('/entrar',{replace:true})
  } catch(error){toast(error.message);logout.disabled=false}
 }
})
window.addEventListener('popstate',()=>{
 if(renderedLocation!==location.pathname+location.search) {
  document.querySelector('#dialog').close()
  render(true)
 }
})

async function processAuthLink() {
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

async function start() {
 try {
  await refresh()
  await render()
 } catch(error) {
  root.innerHTML=`<main id="principal" class="legal" tabindex="-1">${problem(error.message)}</main>`
 }
}
if(supabase) {
 root.innerHTML=`<main id="principal" class="legal">${skeleton()}</main>`
 recovery=sessionStorage.getItem('meucliente.recovery')==='1'
 await processAuthLink()
 await start()
 supabase.auth.onAuthStateChange((event,next)=>{
  if(event==='SIGNED_OUT'){
   clearSessionView()
   if(/^\/(app(?:\/|$)|onboarding)/.test(location.pathname)) setTimeout(()=>render(),0)
  }
  if(next&&session) {
   if(session.user.id===next.user.id) session=next
   else {
    clearSessionView()
    setTimeout(start,0)
   }
  }
 })
} else await start()
