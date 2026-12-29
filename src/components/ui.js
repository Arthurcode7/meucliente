import { escape as e } from '../utils/data.js'
import { shapes } from './icons.js'
const svgBody = markup => markup?.match(/<svg\b[^>]*>([\s\S]*?)<\/svg>/)?.[1] ?? ''
export const icon = (name,size=20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${svgBody(shapes[name])}</svg>`
export const logo = (href = '/') => `<a class="brand" href="${href}" data-route aria-label="MeuCliente, ${href==='/app'?'visão geral':'início'}"><span class="brand-icon">${icon('contact-round',22)}</span><span>Meu<span class="brand-accent">Cliente</span></span></a>`
export const link = (href,label,style='button',symbol='') => `<a data-route class="${style}" href="${href}">${symbol?icon(symbol,17):''}${label}</a>`
export const button = (label,style='button',symbol='',attrs='') => `<button class="${style}" ${attrs}>${symbol?icon(symbol,17):''}${label}</button>`
export const themeButton = () => `<button type="button" class="icon-button" data-theme-toggle aria-label="Alternar tema" title="Alternar tema">${icon('sun',19)}</button>`
export const empty = (title,desc='',symbol='inbox') => `<div class="empty"><span class="feature-icon">${icon(symbol)}</span><strong>${title}</strong>${desc?`<p>${desc}</p>`:''}</div>`
export function input(label,name,value='',opts={}) {
  const { type='text',required=false,max=160,autocomplete='',placeholder='',min,inputmode }=opts
  const field=`<input name="${name}" type="${type}" value="${e(value)}" ${required?'required':''} maxlength="${max}" ${min!==undefined?`minlength="${min}"`:''} ${inputmode?`inputmode="${inputmode}"`:''} ${autocomplete?`autocomplete="${autocomplete}"`:''} placeholder="${e(placeholder)}">`
  if(type==='password') {
    return `<label>${label}<span class="password-field">${field}<button type="button" class="password-toggle" data-toggle-password aria-label="Mostrar senha" aria-pressed="false" title="Mostrar senha">${icon('eye',20)}</button></span></label>`
  }
  return `<label>${label}${field}</label>`
}
// Alterna a visibilidade do campo de senha preservando o texto e a posição do cursor.
export function togglePassword(toggle) {
  const field=toggle.closest('.password-field')?.querySelector('input')
  if(!field) return
  const wasFocused=document.activeElement===field
  const {selectionStart,selectionEnd}=field
  const show=field.type==='password'
  field.type=show?'text':'password'
  toggle.setAttribute('aria-label',show?'Ocultar senha':'Mostrar senha')
  toggle.setAttribute('aria-pressed',String(show))
  toggle.title=show?'Ocultar senha':'Mostrar senha'
  toggle.innerHTML=icon(show?'eye-off':'eye',20)
  if(wasFocused) {
    field.focus()
    if(selectionStart!==null&&selectionEnd!==null) field.setSelectionRange(selectionStart,selectionEnd)
  }
}
export const area = (label,name,value='',max=10000) => `<label>${label}<textarea name="${name}" rows="3" maxlength="${max}">${e(value)}</textarea></label>`
export const select = (label,name,entries,current='',required=false) => `<label>${label}<select name="${name}" ${required?'required':''}>${entries.map(([value,text])=>`<option value="${e(value)}" ${String(current)===String(value)?'selected':''}>${e(text)}</option>`).join('')}</select></label>`
export const formError = '<p class="form-error" role="alert" hidden></p>'
export const heading = (title,subtitle='',actions='') => `<header class="page-heading"><div><h1>${title}</h1>${subtitle?`<p>${subtitle}</p>`:''}</div>${actions?`<div class="actions">${actions}</div>`:''}</header>`
export const skeleton = () => '<div class="skeleton" role="status"><span class="sr-only">Carregando…</span></div>'
let timeout
export function toast(message) {
  const element=document.querySelector('#toast')
  element.textContent=message
  element.classList.add('shown')
  clearTimeout(timeout)
  timeout=setTimeout(()=>element.classList.remove('shown'),4800)
}
export function bindForm(form,handler,updateSubmit) {
  form.addEventListener('submit',async event=>{
    event.preventDefault()
    if (form.dataset.busy) return
    const submit=form.querySelector('[type=submit]')
    const error=form.querySelector('.form-error')
    form.dataset.busy='true'
    form.setAttribute('aria-busy','true')
    submit.disabled=true
    if (error) error.hidden=true
    try { await handler(new FormData(form)) }
    catch (problem) {
      if (error) { error.textContent=problem.message; error.hidden=false }
      else toast(problem.message)
    } finally {
      delete form.dataset.busy
      form.removeAttribute('aria-busy')
      submit.disabled=false
      updateSubmit?.()
    }
  })
}
export function popup(title,body,onSubmit) {
  const dialog=document.querySelector('#dialog')
  dialog.innerHTML=`<div class="dialog-heading"><h2 id="dialog-title">${title}</h2><button class="icon-button" aria-label="Fechar" type="button">${icon('x')}</button></div>${body}`
  dialog.querySelector('.dialog-heading button').onclick=()=>dialog.close()
  if (onSubmit) bindForm(dialog.querySelector('form'),onSubmit)
  if (!dialog.open) dialog.showModal()
  return dialog
}
export function confirmAction(title,description,action,typed=false) {
  popup(title,`<form class="stack"><p>${description}</p>${typed?input('Digite EXCLUIR para confirmar','confirmation','',{required:true}):''}${formError}<div class="actions">${button('Confirmar exclusão','button danger','','type="submit"')}</div></form>`,async data=>{
    if (typed && data.get('confirmation')!=='EXCLUIR') throw new Error('Digite EXCLUIR para confirmar.')
    await action(data)
    closePopup()
  })
}
export const closePopup=()=>document.querySelector('#dialog').close()
