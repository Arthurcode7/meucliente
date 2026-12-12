import { test } from 'node:test'
import assert from 'node:assert/strict'
import { escape,phone,customNumber,decimal,csv,localDate,canAccessPrivate } from '../src/utils/data.js'

test('escapa conteúdo interpolado em HTML',()=>{
 assert.equal(escape('<img src=x onerror="x"> & \'y\''),'&lt;img src=x onerror=&quot;x&quot;&gt; &amp; &#39;y&#39;')
})

test('normaliza números brasileiros, internacionais e prefixos de discagem',()=>{
 for(const [entry,normalized] of [
  ['(11) 99999-0000','+5511999990000'],['+1 (202) 555-0100','+12025550100'],
  ['00 44 20 7946 0958','+442079460958'],['+683 1234','+6831234'],
  [' ','']
 ]) assert.equal(phone(entry),normalized||null)
 for(const invalid of ['123','+0 1234567','+55119texto','++5511999990000','1234567891234567']) assert.throws(()=>phone(invalid))
})

test('aceita valores numéricos que sobrevivem à serialização do cadastro',()=>{
 for(const [input,want] of [['0',0],['-001.4500',-1.45],['.5',0.5],['1.00e-7',1e-7],['-2.5E+3',-2500],['9007199254740991',9007199254740991]]){
  assert.equal(customNumber(input,'Leitura'),want)
 }
})

test('impede arredondamento silencioso, estouro e perda de casas decimais no cadastro',()=>{
 for(const input of ['9007199254740993','-9007199254740993','9007199254740992','0.1234567890123456789','1.0000000000000001','1e-500','1e500','abc']){
  assert.throws(()=>customNumber(input,'Leitura'),/Leitura/,input)
 }
})

test('mantém o valor decimal como texto até chegar ao PostgreSQL',()=>{
 assert.equal(decimal(' 123,45 '),'123.45')
 assert.equal(decimal('9999999999.99'),'9999999999.99')
 assert.equal(decimal(''),null)
 for(const invalid of ['-1','1e4','2.123','10000000000','1.200,00']) assert.throws(()=>decimal(invalid))
})

test('protege CSV contra fórmulas e preserva acentos, aspas e separadores',()=>{
 assert.equal(csv([['José','a;b','Ela disse "oi"','á\nç'],['=1+1','  @cmd','+5511999990000','-1'],['\tfoo','\rfoo',null,false]]),
  '\ufeff"José";"a;b";"Ela disse ""oi""";"á\nç"\r\n"\'=1+1";"\'  @cmd";"\'+5511999990000";"\'-1"\r\n"\'\tfoo";"\'\rfoo";"";"false"')
})

test('a rota privada exige configuração e sessão fora da redefinição',()=>{
 assert.equal(canAccessPrivate(false,{},false),false)
 assert.equal(canAccessPrivate(true,null,false),false)
 assert.equal(canAccessPrivate(true,{},true),false)
 assert.equal(canAccessPrivate(true,{},false),true)
})

test('formata datas com o calendário local',()=>assert.equal(localDate(new Date(2026,0,2,23,59)), '2026-01-02'))
