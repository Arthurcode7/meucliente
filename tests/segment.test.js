import { test } from 'node:test'
import assert from 'node:assert/strict'
import { segmentChoices } from '../src/utils/segment-choices.js'

test('oficina para assistência mantém Marca e campos próprios, reativa sem duplicar',()=>{
 const fields=['Placa do veículo','Marca','Preferência própria','Modelo do aparelho'].map((name,id)=>({id,name,type:'text',active:id!==3}))
 const changes=segmentChoices('Oficina mecânica','Assistência técnica',fields)
 assert.deepEqual(changes.map(c=>[c.field.name,c.action,c.checked]),[
  ['Modelo do aparelho','enable',true],['Defeito informado','create',true],['Placa do veículo','disable',true]
 ])
})

test('revisão no mesmo segmento deixa a remoção de sugestões antigas a critério do usuário',()=>{
 const fields=[{name:'Marca',active:true,type:'text'}]
 assert.equal(segmentChoices('Outros','Outros',fields)[0].checked,false)
 assert.equal(segmentChoices('Oficina mecânica','Outros',fields)[0].checked,true)
})
