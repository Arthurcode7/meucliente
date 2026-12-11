export const segments = ['Barbearia','Salão de beleza','Oficina mecânica','Assistência técnica','Loja','Prestador de serviços','Outros']
export const suggestions = {
  Barbearia: [['Corte preferido','text'],['Barbeiro preferido','text'],['Frequência de visitas','text']],
  'Salão de beleza': [['Serviço preferido','text'],['Profissional preferido','text']],
  'Oficina mecânica': [['Placa do veículo','text'],['Modelo','text'],['Marca','text'],['Ano','number'],['Quilometragem','number']],
  'Assistência técnica': [['Modelo do aparelho','text'],['Marca','text'],['Defeito informado','long']],
  Loja: [['Preferências','long']], 'Prestador de serviços': [['Serviço de interesse','text']], Outros: []
}
export const types = { text:'Texto curto',long:'Texto longo',number:'Número',date:'Data',select:'Seleção de opções',boolean:'Sim ou não' }
export const statuses = { pending:'Pendente', progress:'Em andamento', done:'Concluído', cancelled:'Cancelado' }
export const planPriceCents = 590
export const plan = { name:'Básico', price:'R$ '+(planPriceCents / 100).toFixed(2).replace('.', ','), defaultCustomerLimit:300 }
export const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const initials = name => name.trim().split(/\s+/).slice(0,2).map(word => word[0]).join('').toUpperCase()
export function localDate(date = new Date()) {
  return [date.getFullYear(),date.getMonth()+1,date.getDate()].map(part => String(part).padStart(2,'0')).join('-')
}
export const formatDate = value => value ? new Intl.DateTimeFormat('pt-BR').format(value.length === 10 ? new Date(value+'T12:00:00') : new Date(value)) : '—'
export const money = value => value == null ? '—' : new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value)
export const display = value => typeof value === 'boolean' ? (value ? 'Sim' : 'Não') : (value ?? '—')
export function phone(value) {
  if (!value?.trim()) return null
  const raw = value.trim()
  if (!/^\+?[\d\s().-]+$/.test(raw)) throw new Error('Informe um telefone válido com DDD ou código do país.')
  let digits = raw.replace(/\D/g,'')
  if (raw.startsWith('00')) digits = digits.slice(2)
  else if (!raw.startsWith('+') && [10,11].includes(digits.length)) digits = '55'+digits
  if (!/^[1-9]\d{6,14}$/.test(digits)) throw new Error('Confira o telefone e o código do país.')
  return '+'+digits
}
export function decimal(value) {
  const normalized = value.trim().replace(',','.')
  if (!normalized) return null
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(normalized)) throw new Error('Informe um valor válido com até duas casas decimais.')
  return normalized
}
export function csv(rows) {
  return '\ufeff'+rows.map(row => row.map(value => {
    let cell = String(value ?? '')
    if (/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(cell)) cell = "'"+cell
    return '"'+cell.replaceAll('"','""')+'"'
  }).join(';')).join('\r\n')
}
export const canAccessPrivate = (configured, session, recovery) => Boolean(configured && session && !recovery)
