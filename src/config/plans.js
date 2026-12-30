// Espelho público do catálogo SQL, verificado por tests/plans.test.mjs.
export const plans=[
 {id:'individual',name:'Individual',cents:990,seats:1,customers:300,links:false},
 {id:'professional',name:'Profissional',cents:1490,seats:3,customers:750,links:false},
 {id:'business',name:'Empresarial',cents:1990,seats:5,customers:1500,links:true}
]
export const limits={
 individual:{quoteLimit:30,linkLimit:10,photoLimit:3,costs:false},
 professional:{quoteLimit:100,linkLimit:50,photoLimit:5,costs:true},
 business:{quoteLimit:null,linkLimit:null,photoLimit:5,costs:true}
}
