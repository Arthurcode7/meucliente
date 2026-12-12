import { popup,closePopup,button,input,formError } from '../components/ui.js'
import { escape as e,suggestions,types } from '../utils/data.js'
import { segmentChoices } from '../utils/segment-choices.js'

export function bindSegmentFields(form,org,fields) {
 const segment=form.elements.segment
 const toggle=form.querySelector('#review-fields')
 const panel=form.querySelector('#segment-fields')
 const labels={create:'Adicionar',enable:'Reativar',disable:'Desativar'}
 let choices=[]
 function show(open) {
  toggle.hidden=segment.value!==org.segment
  toggle.setAttribute('aria-expanded',String(open))
  panel.hidden=!open
  choices=open?segmentChoices(org.segment,segment.value,fields):[]
  if(segment.value!==org.segment) {
   const names=suggestions[segment.value].map(([name])=>e(name))
   panel.innerHTML='<p>'+(names.length?'Campos do novo segmento: '+names.join(', ')+'. ':'')+'Ao salvar, você poderá decidir o que fazer com os campos anteriores.</p>'
   return
  }
  panel.innerHTML=!open?'':choices.length?
   `<fieldset class="stack"><legend>Campos de clientes</legend>
   <p>Revise as alterações antes de salvar. Desmarque o que não quiser mudar. Os dados dos campos desativados continuam no perfil dos clientes.</p>
   ${choices.map(({action,field,checked},i)=>`<label class="check"><input type="checkbox" name="change-${i}" ${checked?'checked':''}>${labels[action]} ${e(field.name)} (${types[field.type]}${field.required?', obrigatório':''})</label>`).join('')}</fieldset>`
   :'<p>Nenhuma alteração sugerida para os campos de clientes.</p>'
 }
 segment.onchange=()=>show(segment.value!==org.segment)
 toggle.onclick=()=>show(panel.hidden)
 return data=>{
  const changes={p_previous:org.segment,p_create:[],p_enable:[],p_disable:[]}
  choices.forEach(({action,field},i)=>{
   if(data.has('change-'+i)) changes['p_'+action].push(field.id??field)
  })
  return !panel.hidden?changes:null
 }
}

export function confirmSegmentChange(previous,next,fields,save) {
 const choices=segmentChoices(previous,next,fields)
 const group=action=>choices.filter(c=>c.action===action).map(c=>c.field)
 const old=group('disable')
 const names=old.map(f=>e(f.name)).join(', ')
 const changes={p_previous:previous,p_enable:group('enable').map(f=>f.id),p_create:group('create')}
 const options=[
  ['keep','Manter os campos antigos','Continuar usando os campos junto com os novos.'],
  ['disable','Desativar os campos antigos','Ocultar no cadastro e preservar os valores nos perfis.'],
  ['delete','Excluir os campos e dados antigos','Apagar definitivamente esses campos de todos os clientes.']
 ]
 const dialog=popup('Alterar segmento',`<form class="stack segment-change">
  <p>De <strong>${e(previous)}</strong> para <strong>${e(next)}</strong>.</p>
  <p>${suggestions[next].length?'Os campos de '+e(next)+' ficarão ativos automaticamente.':'O novo segmento não tem campos sugeridos.'}</p>
  ${old.length?`<fieldset class="stack"><legend>O que fazer com os campos anteriores?</legend>
  <p>${names}.</p>
  ${options.map(([value,label,hint])=>`<label class="check"><input type="radio" name="policy" value="${value}" ${value==='disable'?'checked':''}><span><strong>${label}</strong><br>${hint}</span></label>`).join('')}
  </fieldset>`:'<p>Nenhum campo exclusivo do segmento anterior está ativo.</p>'}
  ${formError}<div class="actions"><button class="button secondary" type="button" data-cancel>Cancelar</button>
  ${button('Confirmar alteração','button primary','','type="submit"')}</div></form>`,async data=>{
   const policy=data.get('policy')
   if(policy==='delete'&&old.length) {
    popup('Excluir campos permanentemente?',`<form class="stack">
     <p>Você vai excluir <strong>${names}</strong> e todos os valores desses campos, inclusive de clientes arquivados. Essa ação não pode ser desfeita.</p>
     <p>Os clientes, os atendimentos e os demais campos serão mantidos.</p>
     ${input('Digite EXCLUIR para confirmar','confirmation','',{required:true})}
     ${formError}<div class="actions"><button class="button secondary" type="button" data-cancel>Cancelar</button>
     ${button('Confirmar exclusão','button danger','','type="submit"')}</div></form>`,async confirmation=>{
      const typed=confirmation.get('confirmation')
      if(typed!=='EXCLUIR') throw new Error('Digite EXCLUIR para confirmar.')
      await commit('change_segment_and_remove_fields',{...changes,p_confirmation:typed,p_remove:old.map(({id,updated_at})=>({id,updated_at}))})
     })
    dialog.querySelector('[data-cancel]').onclick=closePopup
    dialog.querySelector('input').focus()
    return
   }
   await commit('update_segment_fields',{...changes,p_disable:policy==='disable'?old.map(f=>f.id):[]})
  })
 dialog.querySelector('[data-cancel]').onclick=closePopup
 async function commit(method,params) {
  const buttons=dialog.querySelectorAll('button[type=button]')
  buttons.forEach(b=>b.disabled=true)
  dialog.oncancel=event=>event.preventDefault()
  try {
   await save(method,params)
   closePopup()
  } finally {
   dialog.oncancel=null
   buttons.forEach(b=>b.disabled=false)
  }
 }
}
