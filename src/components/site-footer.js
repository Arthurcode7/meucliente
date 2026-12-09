import { icon, link, logo } from './ui.js'
import { escape as escapeHtml } from '../utils/data.js'

const defaultEmail = 'arthurggmaxx@gmail.com'
const configuredEmail = import.meta.env.VITE_SUPPORT_EMAIL?.trim() || defaultEmail
const supportEmail = /^[a-z0-9._+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(configuredEmail)
 ? escapeHtml(configuredEmail)
 : defaultEmail

export function siteFooter() {
 return `<footer class="site-footer">
  <div class="site-wrap footer-inner">
   <div class="footer-main">
    <div class="footer-brand">${logo()}<p>Seu espaço para organizar clientes e acompanhar atendimentos.</p></div>
    <nav class="footer-links" aria-label="Links úteis">
     <p class="footer-label">Links úteis</p>
     ${link('/termos','Termos de uso','')}
     ${link('/privacidade','Política de Privacidade','')}
    </nav>
    <div class="footer-links">
     <p class="footer-label">Suporte</p>
     <a href="/#faq">Perguntas frequentes</a>
     <a href="mailto:${supportEmail}" class="footer-contact">${icon('mail',16)}<span>Contato por e-mail<span class="footer-email">${supportEmail}</span></span></a>
    </div>
   </div>
   <div class="footer-bottom"><small>© ${new Date().getFullYear()} MeuCliente. Todos os direitos reservados.</small></div>
  </div>
 </footer>`
}
