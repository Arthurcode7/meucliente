import {decimal,calculate} from './model.js'
export const blankCosts=()=>({materials:'',labor:'',other:'',rate:'',mode:'margin'})
const money=n=>(Number(n)/100).toFixed(2).replace('.',',')
const round=(n,d)=>(n+d/2n)/d
const limit=9000000000000n

export function estimate(c,charged){
 const values=[c.materials,c.labor,c.other]
 if([...values,c.rate].some(x=>! /^(?:\d{1,10}(?:[.,]\d{0,2})?)?$/.test(x)))throw Error('Use valores positivos ou zero, com até duas casas decimais.')
 const rate=decimal(c.rate),margin=c.mode==='margin'
 if(margin&&rate>=10000n)throw Error('A margem precisa ser menor que 100%.')
 if(!values.some(Boolean))return {}
 const cost=values.reduce((sum,x)=>sum+decimal(x),0n)
 const price=margin?round(cost*10000n,10000n-rate):round(cost*(10000n+rate),10000n)
 const suggested=c.rate&&cost&&price<=limit?Number(price):null
 const profit=charged==null?null:charged-Number(cost)
 const actual=charged?(profit<0?'-':'')+money(round(BigInt(Math.abs(profit))*10000n,BigInt(charged)))+'%':null
 return {cost:Number(cost),suggested,profit,actual}
}

// Rateio por peso, com correção dos centavos em uma linha que aceite o resíduo.
export function reprice(doc,target){
 if(!doc.simple||!doc.items.length)throw Error('Ajuste os valores diretamente nos serviços deste orçamento.')
 const discount=decimal(doc.discount),net=BigInt(target)
 if(doc.kind==='%'&&discount>=10000n)throw Error('Reduza o desconto antes de aplicar.')
 const gross=doc.kind==='%'?round(net*10000n,10000n-discount):net+discount
 if(gross>limit)throw Error('Valor acima do limite do orçamento.')
 const qty=doc.items.map(x=>decimal(x.qty,3))
 if(qty.includes(0n))throw Error('Confira as quantidades.')
 const weights=doc.items.map((x,i)=>decimal(x.price)*qty[i])
 const total=weights.reduce((a,b)=>a+b)
 const prices=weights.map((w,i)=>round(gross*(total?w:1n)*1000n,(total||BigInt(weights.length))*qty[i]))
 const line=(i,p)=>round(qty[i]*p,1000n)
 const rest=gross-prices.reduce((s,p,i)=>s+line(i,p),0n)
 for(let i=0;i<prices.length;i++){
  const wanted=line(i,prices[i])+rest
  if(wanted<0n)continue
  const p=round(wanted*1000n,qty[i])
  if(line(i,p)!==wanted)continue
  const items=doc.items.map((x,j)=>({...x,price:money(i===j?p:prices[j])}))
  if(calculate({...doc,items}).total===target)return items
 }
 throw Error('As quantidades impedem esse total exato em centavos. Ajuste os valores unitários.')
}
