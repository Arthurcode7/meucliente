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
    <div class="footer-brand">
     ${logo()}
     <p>Seu espaço para organizar clientes e acompanhar atendimentos.</p>
    </div>
    <div class="footer-groups">
     <section class="footer-links" aria-labelledby="footer-support">
      <h2 class="footer-label" id="footer-support" tabindex="-1">Suporte</h2>
      <a href="mailto:${supportEmail}" class="footer-contact">
       <span class="footer-contact-title"><span class="footer-contact-icon">${icon('mail',16)}</span>Falar com o suporte</span>
       <span class="footer-email">${supportEmail}</span>
      </a>
      <a href="/#faq">Perguntas frequentes</a>
     </section>
     <nav class="footer-links footer-legal" aria-labelledby="footer-legal">
      <h2 class="footer-label" id="footer-legal">Legal e institucional</h2>
      <ul class="footer-legal-list">
       <li>${link('/termos','Termos de uso','footer-legal-link','arrow-right')}</li>
       <li>${link('/privacidade','Política de Privacidade','footer-legal-link','arrow-right')}</li>
       <li><a class="footer-legal-link" href="mailto:${supportEmail}">${icon('arrow-right',17)}Contato</a></li>
      </ul>
     </nav>
    </div>
   </div>
  </div>
  <div class="footer-bottom">
   <div class="site-wrap footer-bottom-inner">
    <small>© ${new Date().getFullYear()} MeuCliente. Todos os direitos reservados.</small>
    ${link('/privacidade','Privacidade e LGPD','footer-privacy','lock-keyhole')}
   </div>
  </div>
 </footer>`
}
