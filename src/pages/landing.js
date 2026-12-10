import { icon,logo,link,themeButton } from '../components/ui.js'
import { plan } from '../utils/data.js'

const menu = [['recursos','Recursos'],['segmentos','Para quem é'],['precos','Planos'],['faq','Perguntas']]
const demoPeople = [['AM','Ana Martins','(11) 90000-0001','Frequente','green'],['RL','Rafael Lima','(11) 90000-0002','Novo cliente','blue'],['JC','Juliana Costa','(11) 90000-0003','Retorno','amber']]
function demo() {
  return `<figure class="preview" data-landing-motion="demo" aria-label="Prévia ilustrativa do painel do MeuCliente">
    <div class="preview-top"><span class="dots"><i></i><i></i><i></i></span><span>${icon('lock-keyhole',12)} app.meucliente</span><span class="preview-label">Prévia ilustrativa</span></div>
    <div class="preview-body">
      <div class="preview-side"><div class="preview-brand"><span class="brand-icon">${icon('contact-round',17)}</span>MeuCliente</div>
        <small>ESPAÇO DE TRABALHO</small>
        ${[['layout-dashboard','Visão geral'],['users-round','Clientes'],['calendar-days','Atendimentos'],['settings','Configurações']].map(([symbol,label],index)=>`<div class="preview-nav ${index===0?'selected':''}">${icon(symbol,14)}${label}</div>`).join('')}
        <div class="preview-user"><span class="avatar">ME</span><span>Minha empresa<small>Área de trabalho</small></span></div>
      </div>
      <div class="preview-main"><div class="preview-crumb">Meu espaço <span>/</span> Visão geral</div><div class="preview-heading"><div><strong>Visão geral</strong><p>Acompanhe as informações do seu negócio.</p></div><span class="preview-action">${icon('plus',13)} Novo cliente</span></div>
        <div class="preview-metrics">${[['users-round','Clientes cadastrados','128'],['user-round-plus','Novos neste mês','12'],['calendar-check','Atendimentos no mês','34']].map(([symbol,label,value])=>`<div><span>${icon(symbol,15)}</span><small>${label}</small><b>${value}</b></div>`).join('')}</div>
        <div class="preview-table"><strong>Clientes recentes</strong><div class="preview-table-head"><span>Cliente</span><span>Telefone</span><span>Tag</span></div>${demoPeople.map(([letters,name,phone,tag,color])=>`<div class="preview-row"><span><i class="avatar ${color}">${letters}</i>${name}</span><span>${phone}</span><span><i class="demo-tag ${color}">${tag}</i></span></div>`).join('')}</div>
      </div>
    </div>
  </figure>`
}
const features = [
 ['users-round','Cadastro de clientes','Encontre contatos, notas e tags sem procurar em várias planilhas.'],
 ['calendar-check','Histórico de atendimentos','Acompanhe visitas, serviços e retornos no perfil de cada cliente.'],
 ['sliders-horizontal','Campos personalizados','Registre as informações que fazem sentido para o seu negócio.'],
 ['tags','Organização com tags','Agrupe clientes por interesse, frequência ou etapa do atendimento.'],
 ['message-circle','Atalho para WhatsApp','Abra uma conversa direto pelo telefone salvo no perfil.'],
 ['download','Exportação em CSV','Baixe seus registros com os campos personalizados da empresa.']
]
const faq = [
 ['Preciso instalar algum aplicativo?','O MeuCliente funciona no navegador do celular, tablet ou computador.'],
 ['O MeuCliente funciona para o meu segmento?','Você pode adaptar os campos de cadastro e as tags à rotina da sua empresa.'],
 ['Quando a assinatura estará disponível?','O produto está em beta. O plano Básico tem preço previsto de '+plan.price+' por mês e será disponibilizado futuramente.'],
 ['Posso baixar meus dados?','Você pode exportar os clientes da sua empresa em CSV na área de configurações.']
]
export function landing() {
 return `<header class="site-header landing-header"><div class="site-wrap header-inner">${logo()}<nav aria-label="Navegação principal">${menu.map(([id,name])=>`<a href="#${id}">${name}</a>`).join('')}</nav><div class="header-actions">${themeButton()}${link('/entrar','Entrar','button ghost')}${link('/cadastro','Criar conta','button primary')}</div></div></header>
 <main id="principal" class="landing-content">
 <section class="hero"><div class="site-wrap hero-grid"><div class="hero-copy">
  <span class="hero-kicker">${icon('briefcase-business',16)} CRM para pequenos negócios</span>
  <h1>Seus clientes,<br> <em>em um só lugar.</em></h1>
  <p>Organize contatos e acompanhe o histórico de cada cliente, do primeiro atendimento ao próximo retorno.</p>
  <div class="hero-actions"><a href="/cadastro" data-route class="button primary large">Começar grátis ${icon('arrow-right',18)}</a><a class="button secondary large" href="#recursos">Conhecer recursos</a></div>
  <ul class="hero-notes"><li>${icon('circle-check',16)} Beta grátis, sem cartão</li><li>${icon('lock-keyhole',16)} Acesso por conta</li></ul>
 </div>${demo()}</div></section>
 <section class="segment-strip" id="segmentos"><div class="site-wrap"><h2>Para quem faz o próprio negócio acontecer</h2><div class="segment-list" data-landing-motion="group">${[['scissors','Barbearias'],['sparkles','Salões de beleza'],['wrench','Oficinas'],['smartphone','Assistências técnicas'],['store','Lojas'],['briefcase-business','Prestadores de serviços']].map(([symbol,title])=>`<span>${icon(symbol,20)}${title}</span>`).join('')}</div></div></section>
 <section class="site-section site-wrap" id="recursos"><div class="section-heading" data-landing-motion><span>RECURSOS</span><h2>Menos planilhas. Mais atenção aos clientes.</h2><p>As ferramentas essenciais para organizar o dia a dia do seu negócio.</p></div><div class="features" data-landing-motion="group">${features.map(([symbol,title,description])=>`<article><span class="feature-icon">${icon(symbol)}</span><h3>${title}</h3><p>${description}</p></article>`).join('')}</div></section>
 <section class="price-section" id="precos"><div class="site-wrap"><div class="section-heading"><span>PLANOS</span><h2>Comece com o essencial</h2><p>Use o MeuCliente gratuitamente durante a fase beta.</p></div><article class="price-card" data-landing-motion><h3>${plan.name}</h3><p class="price">${plan.price} <small>/ mês</small></p><p>Preço previsto. A assinatura comercial será disponibilizada futuramente.</p><ul><li>Até ${plan.defaultCustomerLimit} clientes ativos</li><li>Campos personalizados, tags e pesquisa</li><li>Histórico e atalho para WhatsApp</li></ul>${link('/cadastro','Criar conta no beta','button primary')}</article></div></section>
 <section class="site-section site-wrap" id="faq"><div class="section-heading"><h2>Perguntas frequentes</h2></div><div class="faq" data-landing-motion>${faq.map(([q,a])=>`<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div></section>
 <section class="site-wrap"><div class="cta" data-landing-motion><h2>Seu próximo atendimento começa aqui.</h2>${link('/cadastro','Criar conta grátis','button primary large')}</div></section>
 </main>`
}
export function legal(path) {
 const privacy=path==='/privacidade'
 return `<header class="site-header"><div class="site-wrap header-inner">${logo()}${themeButton()}</div></header><main id="principal" class="legal panel"><h1>${privacy?'Aviso de privacidade':'Termos de uso'}</h1><p><strong>Modelo inicial sujeito a revisão jurídica antes do lançamento comercial.</strong></p>${privacy?`<h2>Dados e finalidade</h2><p>O MeuCliente usa e-mail, nome e informações da empresa para autenticar responsáveis e manter o espaço de trabalho. Os dados dos clientes são cadastrados pela empresa para organizar contatos e atendimentos.</p><h2>Acesso, exportação e exclusão</h2><p>Use as configurações para baixar os clientes em CSV ou excluir a conta e os dados da empresa. Para solicitações de titulares sobre registros de clientes, procure a empresa que realizou o cadastro. O contato do operador e os prazos de retenção e backup deverão ser definidos antes do lançamento.</p>`:`<h2>Uso do beta</h2><p>O acesso passa por cadastro, confirmação de e-mail e configuração da empresa. Durante o beta, o produto é gratuito. As condições comerciais futuras serão apresentadas antes de qualquer contratação.</p><h2>Responsabilidade pelo cadastro</h2><p>Cadastre somente informações necessárias e que sua empresa esteja autorizada a tratar. Evite inserir documentos pessoais, dados médicos ou outros dados sensíveis. Mantenha suas credenciais protegidas.</p>`}${link('/','Voltar ao início','button secondary')}</main>`
}


export function observeLandingMotion(root) {
 if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return
 const observer=new IntersectionObserver(entries=>{
  for (const { target, isIntersecting } of entries) {
   if (!isIntersecting) continue
   target.classList.add('motion-visible')
   if(target.parentElement?.dataset.landingMotion==='group') target.parentElement.classList.add('motion-visible')
   observer.unobserve(target)
  }
 },{threshold:0.15})
 for (const element of root.querySelectorAll('[data-landing-motion]')) {
  if(element.dataset.landingMotion==='group') {
   for(const child of element.children) observer.observe(child)
  } else observer.observe(element)
 }
 return observer
}
