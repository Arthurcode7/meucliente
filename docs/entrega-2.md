# MeuCliente 2.0 • validação local

**Publicação bloqueada.** A equipe está no Vercel Hobby, incompatível com o uso comercial solicitado. Não houve push, deploy, alteração de credenciais, contratação ou escrita em produção. Nenhum custo adicional contratado. URL da nova versão indisponível.

## Produto

| Mensalidade | Usuários com proprietário | Clientes ativos | Equipe |
|---|---:|---:|---|
| Individual • R$ 9,90 | 1 | 300 | Proprietário |
| Profissional • R$ 14,90 | 3 | 750 | Permissões de CRM e orçamentos |
| Empresarial • R$ 19,90 | 5 | 1.500 | Também delega links de aprovação |

Todos preservam atendimentos, histórico, PDF, fotos, assinatura e aprovação por link pelo proprietário. Dois acessos simultâneos por pessoa, controlados pelo identificador da sessão. Não há identificação física do aparelho. Renovação mensal manual por Pix. Troca de plano ao fim do período pago, com ajuste de vagas pelo titular e preservação dos dados. Detalhes em [matriz e controles](planos.md).

## Verificações

- Lint e build passaram. npm audit não apontou dependências vulneráveis. Não houve auditoria externa.
- 29 testes unitários e 22 verificações de banco passaram, incluindo grupos contabilizados pelo executor. Foram validados limites, isolamento, perfis, revogação, sessões, expiração, webhook, confirmação repetida e estorno com dados simulados.
- WebKit passou em 6 de 6 cenários de equipe, aprovação, PDF e orçamentos. Nenhum teste reprovado nas últimas execuções das suítes.
- Chromium com Auth, Mailpit e PostgreSQL locais passou em 40 de 40 cenários. Inclui cadastro, recuperação, CRM, assinatura, versão, PDF, links e preparação da mensagem de WhatsApp. A última alteração posterior foi ocultar o botão de excluir tag do funcionário. A proteção já existia no banco.
- Conta Individual fictícia com 299 ativos e 20 inclusões concorrentes aceitou uma. Com 300, recusou todas as 20. Resultado final 300 ativos, 302 arquivados. P95 local no lote de cadastros pela interface de 261 ms e pela API de 5 ms.
- Conta Profissional com duas vagas e seis convites simultâneos aceitou dois. A entrada com e-mail confirmado e a remoção com sessão aberta foram verificadas.
- Capacidade em PostgreSQL embarcado via PGlite com 12 migrações, 300 empresas, 300 assinaturas ativas, 300 usuários com sessão simulada, 599 clientes e 300 orçamentos. Uma conexão, 4,19 s, pico de memória do processo 1.056 MiB. P95 de cadastro 0,80 ms e orçamento 1,97 ms. A contagem com filtro explícito de empresa levou 0,49 ms contra 11,72 ms apenas com RLS. Manter o filtro junto com a política. Sem extrapolação para 300 usuários simultâneos.

## Equipe e revisões

Agentes em ondas, com apoio de implementação por especialidade. Skills de Supabase e Vercel apoiaram a revisão de infraestrutura e banco.

| Frente | Atividade |
|---|---|
| 01 | Auditoria do CRM, contratos anteriores e aprovação digital |
| 02 | Diferenciação por volume, equipe e delegação |
| 03 | Revisão dos preços, benefícios e preservação dos contratos |
| 04 | Cards, comparação e seleção de plano |
| 05 | Catálogo, permissões e validação de Pix |
| 06 | Integração de permissões aos orçamentos |
| 07 | Documentação dos planos, conciliação e recuperação |
| 08 | Fluxos da página de preços, configurações e testes de navegador |
| 09 | Testes de autorização, isolamento e restrições de plano |
| 10 | Carga sintética e verificação independente do teto de clientes |
| 11 | Sessões, revogação e controles de dispositivos |
| 12 | Inventário de ferramentas e instruções |
| 13 | Interface de convites e membros |
| 14 | Conferência de infraestrutura e roteiro de publicação |
| 15 | Revisão estática de contratos e impedimentos à publicação |

A revisão final identificou exclusão ampla demais, consulta de histórico sem permissão e retorno indevido ao cadastro durante suspensão. Reservamos exclusões permanentes ao proprietário, serializamos alterações com as permissões, filtramos o histórico e criamos aviso de suspensão. Regressão de exclusão e de suspensão aprovada no banco. A revisão não equivale à validação comercial.

## Pendências

Confirmar hospedagem comercial autorizada, histórico remoto de migrações (consulta expirou), backup restaurável e staging integrado. Validar credenciais, API e webhook reais em sandbox, troca de plano no ambiente integrado, envio físico por WhatsApp e aparelhos reais. Revalidar o pacote anterior de aprovação, aplicar migrações em ordem e atualizar a Edge Function quotes somente após homologação. Sem execução de smoke tests de produção. Consulte [publicação e recuperação](publicacao-2.md) e [Pix](mercadopago.md).

Nenhuma dependência nova. As quatro migrações novas tratam sessões, planos e equipes, permissões de orçamentos e cobrança. A migração anterior de compartilhamento foi preservada.

## Arquivos da atualização

A indica criação e M indica modificação.

~~~
M	README.md
M	api/quotes.js
A	docs/entrega-2.md
M	docs/mercadopago.md
A	docs/planos.md
A	docs/publicacao-2.md
M	docs/recebimentos.md
M	package.json
M	server/mercadopago.js
M	server/pix-handlers.js
A	src/config/plans.js
M	src/main.js
M	src/pages/auth.js
M	src/pages/customers.js
A	src/pages/devices.js
M	src/pages/interactions.js
M	src/pages/landing.js
A	src/pages/plans.js
M	src/pages/settings.js
A	src/pages/team.js
M	src/quotes/editor.js
M	src/quotes/page.js
M	src/services/supabase.js
A	src/styles/plans.css
M	src/utils/data.js
A	supabase/migrations/20261230000000_sessions.sql
A	supabase/migrations/20261230000100_plans.sql
A	supabase/migrations/20261230000150_team_quotes.sql
A	supabase/migrations/20261230000200_billing.sql
M	supabase/tests/auth-fixture.sql
A	supabase/tests/local-plans.sql
A	tests/capacity.mjs
M	tests/database.test.mjs
M	tests/decision.spec.js
M	tests/pix.test.js
A	tests/plans.test.mjs
M	tests/public.spec.js
A	tests/sessions.test.mjs
M	tests/supabase.spec.js
~~~
