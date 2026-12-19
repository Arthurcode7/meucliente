import {test} from 'node:test'
import assert from 'node:assert/strict'
import {calculate,fresh,item} from '../src/quotes/model.js'
import {validInk} from '../src/quotes/ink.js'
const draft=()=>fresh({org:{name:'Exemplo'},session:{user:{}}})
test('Orçamento: centavos, descontos em cascata e parcelas com resto',()=>{
 const d=draft()
 Object.assign(d,{items:[{...item(),price:'10,10',qty:'1.5',discount:'10',kind:'%'},{...item(),category:'Material',price:'10.99',discount:'1'}],count:'3',discount:'5',kind:'%',fee:'1',deposit:'2'})
 const m=calculate(d)
 assert.deepEqual(m.lines,[{cut:152,total:1363},{cut:100,total:999}])
 assert.equal(m.total,2344)
 assert.deepEqual(m.installments,[715,715,714])
 for(const change of [{discount:'101'},{count:'0'},{deposit:'100'},{fee:'-1'},{fee:'2.123'}])assert.throws(()=>calculate({...d,...change}))
})
test('Assinatura recusa toque vazio e traço estático',()=>{
 assert.equal(validInk([]),false)
 assert.equal(validInk([Array(15).fill([1,2])]),false)
 assert.equal(validInk([[[2,3],[86,22],[56,70],[181,420]]]),true)
})
