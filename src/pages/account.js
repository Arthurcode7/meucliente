// Ponto de entrada compartilhado das telas que precisam de uma sessão.
export { supabase, account, rows } from '../services/supabase.js'
export { authPage, bindAuth, pending, onboarding, bindOnboarding } from './auth.js'
export { dashboard } from './dashboard.js'
