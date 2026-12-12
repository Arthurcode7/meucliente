import { escape as e,suggestions,types } from '../utils/data.js'

export function segmentChoices(previous,next,fields) {
 const target=suggestions[next]
 // No ajuste manual, a empresa pode ter trocado de segmento antes desta atualização.
 const old=previous===next?Object.values(suggestions).flat():suggestions[previous]
 const choices=[]
 for(const [name,type] of target) {
  const matches=fields.filter(f=>f.name.trim().toLowerCase()===name.toLowerCase())
  if(matches.some(f=>f.active)) continue
  const existing=matches.find(f=>f.type===type)??matches[0]
  choices.push(existing
   ?{action:'enable',field:existing,checked:existing.type===type&&!existing.required}
   :{action:'create',field:{name,type},checked:true})
 }
 for(const field of fields) {
  if(!field.active||target.some(([name])=>name===field.name)) continue
  if(old.some(([name,type])=>field.name===name&&field.type===type)) {
   choices.push({action:'disable',field,checked:previous!==next&&!field.required})
  }
 }
 return choices
}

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
