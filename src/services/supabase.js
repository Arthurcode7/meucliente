import { createClient } from '@supabase/supabase-js'
const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

function validConfig() {
  if (!url || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key ?? '')) return false
  try {
    const parsed = new URL(url)
    return parsed.protocol==='https:' || (parsed.protocol==='http:' && ['localhost','127.0.0.1'].includes(parsed.hostname))
  } catch { return false }
}
export const supabase = validConfig() ? createClient(url,key,{auth:{flowType:'pkce',detectSessionInUrl:false}}) : null
const messages = {
  invalid_credentials:'E-mail ou senha incorretos.',
  email_not_confirmed:'Confirme seu e-mail antes de entrar.',
  user_already_exists:'Já existe uma conta para este e-mail.',
  weak_password:'Escolha uma senha mais forte.',
  same_password:'Escolha uma senha diferente da atual.',
  email_address_not_authorized:'O serviço de e-mail ainda não permite enviar para este endereço.',
  email_address_invalid:'Confira o endereço de e-mail e tente novamente.',
  over_email_send_rate_limit:'Aguarde alguns minutos antes de solicitar outro e-mail.',
  otp_expired:'O link expirou. Solicite um novo e-mail.',
  '23505':'Já existe um registro com essas informações.',
  '23503':'Um registro relacionado não está mais disponível.',
  '23514':'Confira os valores preenchidos.',
  '42501':'Você não tem acesso a este recurso.'
}
export async function result(request) {
  const {data,error,count} = await request
  if (error) {
    const allowed = /^(Ative ou renove seu plano\.|Convite inválido ou expirado\.|Esta conta já participa de uma empresa\.|Já existe um vínculo ou convite para este e-mail\.|Limite de usuários atingido\.|A delegação de links exige o plano Empresarial\.|Limite de clientes ativos atingido|Preencha o campo obrigatório .+|Valor inválido para .+|Cliente indisponível|(?:Cliente alterado|Campos alterados)\. Reabra o formulário para continuar\.)$/
    throw new Error(messages[error.code] ?? (allowed.test(error.message)?error.message:'Não foi possível concluir a operação. Tente novamente.'))
  }
  return {data,count}
}
export async function rows(request) { return (await result(request)).data }
export const table = name => supabase.from(name)
export const scoped = (name,org,columns='*') => table(name).select(columns).eq('organization_id',org)
export const rpc = (name,params) => rows(supabase.rpc(name,params))
export async function account(user) {
  if(!await rpc('register_session',{})){
    await supabase.auth.signOut({scope:'local'})
    throw Error('Sessão encerrada. Entre novamente para autorizar este dispositivo.')
  }
  const [organizations, profile] = await Promise.all([
    rows(table('organizations').select().order('created_at').limit(1)),
    rows(table('profiles').select().eq('id',user.id).maybeSingle())
  ])
  const org=organizations[0]??null
  if(!org)return {org,profile,suspended:await rpc('team_suspended',{})}
  const rights=await rpc('workspace_rights',{org:org.id})
  return {org,profile,...rights}
}
