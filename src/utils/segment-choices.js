import { suggestions } from './data.js'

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
