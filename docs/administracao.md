# Administração do MeuCliente

Entre com a conta responsável e abra Configurações → Abrir painel administrativo. A visão geral fica em `/app/admin`. As demais páginas usam os sufixos `/oficinas`, `/oficinas/:id`, `/pagamentos`, `/alertas` e `/auditoria`.

## Publicação e acesso

1. Aplique as migrações 20261230000400 e 20261230000500 após as de planos e cotas. Confira a existência de assinaturas vencidas antes de ativar os bloqueios.
2. Um operador autorizado do banco deve conferir o UUID da conta verificada e inserir somente esse UUID em public.platform_admins. O índice permite uma única linha. Para revogar, remova o vínculo e revogue as sessões. Nunca use metadados editáveis para conceder acesso.
3. Publique o Worker após validar as RPCs. A navegação carrega a estrutura pública da SPA. Cada consulta ou comando protegido exige sessão válida e vínculo de administrador no servidor. As tabelas internas não estão disponíveis por REST.

## Cobrança e retenção

O painel contabiliza recebimentos pela ativação confirmada em produção, descontando registros revertidos. O MRR considera os planos com cobertura paga vigente. Em Liberar acesso, escolha o plano e de 1 a 3.650 dias, informe o motivo e confirme. O plano muda imediatamente e os dias são somados ao prazo restante. Não quita um Pix. As datas comerciais dos relatórios usam São Paulo.

O banco calcula o estado a cada consulta, sem cron. Após três dias de tolerância começa o bloqueio. Depois de 30 dias bloqueada a empresa entra em revisão por mais sete dias. A auditoria materializa transições ao consultar o dashboard ou a auditoria e antes das operações e pagamentos. A oficina recebe aviso no aplicativo e o proprietário pode exportar os clientes em CSV. Os links públicos já enviados seguem suas próprias regras de validade.

Só há desativação lógica após confirmação com EXCLUIR. A restauração preserva o vencimento anterior. Não existe purge automático. Antes de qualquer exclusão definitiva, confirme obrigações de retenção, exporte banco e objetos privados do Storage separadamente, proteja as cópias, valide restauração em ambiente isolado e obtenha autorização específica. Revise a retenção das cópias e da auditoria.

## Validação

Execute npm run lint, npm test e npm run test:db. O cenário Administração em tests/decision.spec.js exige a pilha de QA local com Postgres descartável, psql, GoTrue, PostgREST, Mailpit e Worker. Use ENV=staging, TEST_ACCOUNT=true, QA_ADMIN_DB apontando ao banco local e MEUCLIENTE_TEST_SUPABASE=1. Nunca rode esse cenário com credenciais de produção.
