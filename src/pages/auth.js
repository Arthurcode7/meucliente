import {joinForm,bindJoin} from './team.js'
import { logo,themeButton,link,button,input,area,select,formError,bindForm,toast,icon } from '../components/ui.js'
import { escape as e,segments,suggestions,types,phone } from '../utils/data.js'
import { supabase,rows,rpc } from '../services/supabase.js'
import { remainingEmailWait,requestAuthEmail } from '../services/auth-email-cooldown.js'
const modes = {
 '/entrar':['Entre na sua conta','Acesse o espaço de trabalho da sua empresa.','Entrar'],
 '/cadastro':['Crie sua conta','Comece a organizar seus clientes.','Criar minha conta'],
 '/confirmar':['Confirme seu e-mail','Informe o e-mail do cadastro para pedir um novo link de confirmação.','Reenviar confirmação'],
 '/recuperar':['Recupere sua senha','Vamos enviar um link de redefinição para seu e-mail.','Enviar link'],
 '/redefinir':['Defina sua nova senha','Use pelo menos oito caracteres.','Salvar nova senha']
}
const resendLink = () => link('/confirmar','Reenviar confirmação','text-link')
const password = (label='Senha',name='password',mode='new-password') => input(label,name,'',{type:'password',min:mode==='current-password'?undefined:8,max:128,required:true,autocomplete:mode})
const authShell = (title,description,content) => `<header class="site-header"><div class="site-wrap header-inner">${logo()}${themeButton()}</div></header><main id="principal" class="auth-wrap"><section class="auth-card panel"><span class="feature-icon">${icon('contact-round',24)}</span><h1>${title}</h1><p>${description}</p>${content}</section></main>`
export function pending() {
 return authShell('Configuração pendente','Conecte o MeuCliente a um projeto Supabase para habilitar contas e dados do CRM.',`<p>Preencha as variáveis do arquivo <code>.env.example</code> em <code>.env.local</code> e aplique as migrations conforme o README.</p>${link('/','Voltar ao início','button secondary')}`)
}
export function authPage(path,recovery) {
 const [title,description,action]=modes[path]
 if(path==='/redefinir' && !recovery) return authShell(title,'Abra o link recebido por e-mail para redefinir sua senha.',link('/recuperar','Solicitar link','button primary'))
 const signup=path==='/cadastro'
 const login=path==='/entrar'
 const reset=path==='/redefinir'
 const resend=path==='/confirmar'
 const requestsEmail=resend||path==='/recuperar'
 return authShell(title,description,`<form class="stack" id="auth-form">
 ${signup?input('Nome do responsável','responsible','',{required:true,autocomplete:'name'})+input('Nome da empresa','company','',{required:true,autocomplete:'organization'}):''}
 ${!reset?input('E-mail','email','',{type:'email',required:true,max:254,autocomplete:'email'}):''}
 ${path!=='/recuperar'&&!resend?password('Senha','password',login?'current-password':'new-password'):''}
 ${signup||reset?password('Confirme a senha','confirmation'):''}
 ${login?link('/recuperar','Esqueci minha senha','text-link')+resendLink():''}
 ${signup?resendLink():''}
 ${signup?`<p class="muted">Ao criar a conta, você aceita os ${link('/termos','termos de uso','text-link')} e consulta o ${link('/privacidade','aviso de privacidade','text-link')}.</p>`:''}
 ${formError}${requestsEmail?'<p class="muted" data-email-status role="status" hidden></p><p class="muted" id="email-wait" hidden></p>':''}${button(action,'button primary','','type="submit"')}</form>
 <div class="auth-bottom">${reset?'<button type="button" data-logout class="text-link">Cancelar e sair</button>':login?'Ainda não tem conta? '+link('/cadastro','Cadastre-se','text-link'):link('/entrar','Voltar ao login','text-link')}</div>`)
}
export function bindAuth(path,ctx) {
 const form=document.querySelector('#auth-form')
 if(!form) return
 const flow=path==='/confirmar'?'confirmation':path==='/recuperar'?'recovery':null
 const status=form.querySelector('[data-email-status]')
 const timer=form.querySelector('#email-wait')
 const submit=form.querySelector('[type=submit]')
 let wasWaiting=false
 const announce=message=>{
  status.hidden=false
  status.textContent=message
 }
 const updateWait=()=>{
  if(!flow || !form.isConnected) return
  const seconds=remainingEmailWait(flow)
  timer.hidden=!seconds
  const label=seconds?`Você pode solicitar outro e-mail em ${seconds} s.`:''
  if(timer.textContent!==label) timer.textContent=label
  submit.disabled=Boolean(seconds || form.dataset.busy)
  if(seconds && !wasWaiting) submit.setAttribute('aria-describedby','email-wait')
  if(!seconds && wasWaiting) {
   submit.removeAttribute('aria-describedby')
   announce('Agora você pode solicitar outro e-mail.')
  }
  wasWaiting=Boolean(seconds)
 }
 if(flow) {
  updateWait()
  const interval=setInterval(()=>{
   if(form.isConnected) updateWait()
   else clearInterval(interval)
  },250)
 }
 const send=async (emailFlow,request)=>{
  const attempt=await requestAuthEmail(emailFlow,request)
  if(attempt.busy) throw new Error('Já há uma solicitação em andamento em outra aba.')
  if(attempt.waiting) {
   const message=`Aguarde ${remainingEmailWait(emailFlow)} s para solicitar outro e-mail.`
   if(!flow) throw new Error(message)
   announce(message)
   return null
  }
  return {data:await rows(attempt.result)}
 }
 bindForm(form,async data=>{
  const email=data.get('email')?.trim()
  const passwordValue=data.get('password')
  if (data.has('confirmation') && passwordValue!==data.get('confirmation')) throw new Error('As senhas precisam ser iguais.')
  if(path==='/cadastro') {
   const responsible=data.get('responsible').trim()
   const company=data.get('company').trim()
   if(!responsible || !company) throw new Error('Informe seu nome e o nome da empresa.')
   const {data:response}=await send('confirmation',()=>supabase.auth.signUp({email,password:passwordValue,options:{emailRedirectTo:location.origin+'/confirmar',data:{responsible,company}}}))
   if(response.session) { await ctx.refresh(); ctx.go('/app'); return }
   form.innerHTML='<p role="status">Confira sua caixa de entrada e confirme seu e-mail para continuar. Se a mensagem não aparecer, verifique o spam.</p>'+resendLink()
  }
  if(path==='/entrar') {
   await rows(supabase.auth.signInWithPassword({email,password:passwordValue}))
   await ctx.refresh()
   ctx.go('/app')
  }
  if(path==='/confirmar') {
   status.hidden=true
   if(await send(flow,()=>supabase.auth.resend({type:'signup',email,options:{emailRedirectTo:location.origin+'/confirmar'}})))
    announce('Se houver um cadastro aguardando confirmação, você receberá um novo link. Confira também o spam.')
  }
  if(path==='/recuperar') {
   status.hidden=true
   if(await send(flow,()=>supabase.auth.resetPasswordForEmail(email,{redirectTo:location.origin+'/redefinir'})))
    announce('Se o endereço estiver cadastrado, você receberá um link para redefinir sua senha.')
  }
  if(path==='/redefinir') {
   await rows(supabase.auth.updateUser({password:passwordValue}))
   ctx.setRecovery(false)
   await ctx.refresh()
   toast('Senha atualizada.')
   ctx.go('/app')
  }
 },updateWait)
}
export function onboarding(session) {
 const meta=session.user.user_metadata ?? {}
 return authShell('Configure sua empresa','Você pode ajustar os campos sugeridos agora ou nas configurações.',`${joinForm()}<form id="onboard" class="stack">
 ${input('Nome da empresa','name',meta.company,{required:true})}${input('Nome do responsável','responsible',meta.responsible,{required:true})}
 ${select('Segmento','segment',segments.map(value=>[value,value]))}${input('Telefone comercial (opcional)','phone','',{type:'tel',max:40,placeholder:'+55 11 90000-0000'})}
 <fieldset><legend>Campos sugeridos</legend><div class="stack" id="suggestions"></div></fieldset>
 ${formError}${button('Concluir configuração','button primary','','type="submit"')}</form><div class="auth-bottom"><button type="button" data-logout class="text-link">Sair da conta</button></div>`)
}
export function bindOnboarding(ctx) {
 bindJoin(ctx)
 const form=document.querySelector('#onboard')
 const segment=form.elements.segment
 const container=form.querySelector('#suggestions')
 const show=()=>{
  container.innerHTML=suggestions[segment.value].map(([name,type],index)=>`<div class="suggestion"><label class="check"><input aria-label="Incluir ${e(name)}" type="checkbox" name="use-${index}" checked></label>${input('Nome do campo','name-'+index,name,{max:100})}${select('Tipo','type-'+index,Object.entries(types),type)}<div class="suggestion-options" hidden>${area('Opções (uma por linha)','options-'+index,'',10000)}</div></div>`).join('')||'<p class="muted">Você poderá criar campos nas configurações.</p>'
  for(const selectType of container.querySelectorAll('select')) {
   selectType.onchange=()=>{ selectType.closest('.suggestion').querySelector('.suggestion-options').hidden=selectType.value!=='select' }
  }
 }
 segment.onchange=show
 show()
 bindForm(form,async data=>{
  const fields=suggestions[segment.value].flatMap((_,i)=>{
   if(!data.has('use-'+i)) return []
   const name=data.get('name-'+i).trim()
   const type=data.get('type-'+i)
   const options=type==='select'?[...new Set(data.get('options-'+i).split('\n').map(value=>value.trim()).filter(Boolean))]:[]
   if(!name) throw new Error('Nomeie os campos selecionados.')
   if(type==='select'&&(!options.length||options.length>100)) throw new Error('Informe de 1 a 100 opções para '+name+'.')
   return [{name,type,options}]
  })
  await rpc('onboard',{p_name:data.get('name'),p_responsible:data.get('responsible'),p_segment:data.get('segment'),p_phone:phone(data.get('phone')),p_fields:fields})
  await ctx.refresh()
  toast('Empresa configurada.')
  ctx.go('/app')
 })
}
