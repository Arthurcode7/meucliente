import {link} from '../components/ui.js'
import {formatDate} from '../utils/data.js'
import {rpc} from '../services/supabase.js'
import {limits} from '../config/plans.js'

export const usageFor=ctx=>rpc('quote_usage',{org:ctx.org.id})
export const fullQuotes=u=>u.quoteLimit!=null&&u.quotes>=u.quoteLimit
export const fullLinks=u=>u.linkLimit!=null&&u.links>=u.linkLimit

export function usagePanel(u,compact=false){
 if(u.quoteLimit==null&&u.linkLimit==null)return ''
 const blocked=[fullQuotes(u)&&'orçamentos',fullLinks(u)&&'links de aprovação'].filter(Boolean)
 const upgrade=u.plan==='professional'||u.quotes>=limits.professional.quoteLimit||u.links>=limits.professional.linkLimit?'Empresarial':'Profissional'
 const notice=blocked.length?`<p role="status">Limite mensal de ${blocked.join(' e ')} atingido. Renova em ${formatDate(u.renews)} (Brasília). Para ampliar o limite, consulte o plano ${upgrade}.</p>
 ${link('/app/configuracoes?planos=1','Ver planos','button secondary')}`:''
 if(compact)return notice
 return `<div class="actions"><span>Orçamentos: <strong>${u.quotes} de ${u.quoteLimit}</strong> neste mês</span>
 <span>Links de aprovação: <strong>${u.links} de ${u.linkLimit}</strong> neste mês</span></div>${notice}`
}
