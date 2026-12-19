import {test} from 'node:test'
import assert from 'node:assert/strict'
import {calculate,fresh,item,startCopy,models,photoLimit,totals,clauses} from '../src/quotes/model.js'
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

test('Proposta rápida usa dados mínimos, cinco fotos e total sem campos financeiros extras',()=>{
 const q=draft()
 assert.equal(photoLimit,5)
 assert.equal(q.terms,clauses)
 assert.equal(q.items[0].qty,'1')
 assert.ok(!('logo' in q||'color' in q||'style' in q))
 assert.equal(Date.parse(q.valid)-Date.parse(q.issued),7*86400000)
 assert.deepEqual(models.Automotivo,['Veículo','Placa'])
 q.items=['350','250','150'].map(price=>({...item(),price}))
 assert.equal(calculate(q).total,75000)
 q.discount='50'
 assert.deepEqual(totals(calculate(q),true).map(([label])=>label),['Subtotal','Desconto','Total'])
 assert.equal(calculate(q).total,70000)
})
test('Cópia de orçamento antigo mantém conteúdo sem importar marca ou assinatura',()=>{
 const old={...draft(),companySign:[[[12,10]]],logo:'antigo',company:{name:'Loja',footer:'Antigo'}}
 const copy=startCopy(old)
 assert.equal(copy.company.name,'Loja')
 assert.equal(copy.companySign,undefined)
 assert.equal(copy.company.footer,undefined)
 assert.equal(copy.logo,undefined)
 assert.equal(old.company.footer,'Antigo')
})

import {estimate,blankCosts,reprice} from '../src/quotes/pricing.js'
test('Margem, acréscimo, vazios, prejuízo e limites',()=>{
 const c={...blankCosts(),materials:'300',labor:'150',other:'50',rate:'20'}
 assert.deepEqual(estimate(c,62500),{cost:50000,suggested:62500,profit:12500,actual:'20,00%'})
 assert.equal(estimate({...c,mode:'markup'}).suggested,60000)
 assert.equal(estimate(c,40000).actual,'-25,00%')
 assert.equal(estimate(c,0).actual,null)
 assert.deepEqual(estimate(blankCosts()),{})
 assert.throws(()=>estimate({...c,rate:'100'}))
 assert.throws(()=>estimate({...c,labor:'-1'}))
})
test('Rateio preserva desconto e recusa diferença de centavos',()=>{
 const d={...draft(),items:[{...item(),price:'10'},{...item(),price:'30'}],discount:'10',kind:'%'}
 for(const target of [62500,60000,12345]){
  const items=reprice(d,target)
  assert.equal(calculate({...d,items}).total,target)
 }
 assert.throws(()=>reprice({...draft(),items:[{...item(),qty:'2'}]},101))
})
