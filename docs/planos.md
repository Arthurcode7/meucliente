# Planos mensais do MeuCliente

Especificação da versão 2.0 no repositório. A implantação depende das verificações em [Publicação e recuperação](publicacao-2.md).

## Matriz comercial e técnica

| Recurso | Individual | Profissional | Empresarial | Motivo e controle no servidor |
| --- | ---: | ---: | ---: | --- |
| Mensalidade | R$ 9,90 | R$ 14,90 | R$ 19,90 | O catálogo SQL fixa 990, 1490 e 1990 centavos. O Pix confere plano, moeda e valor. |
| Pessoas por empresa, incluindo proprietário | 1 | 3 | 5 | Profissional admite dois funcionários e Empresarial quatro. `seats_used` inclui convites válidos. |
| Clientes ativos | 300 | 750 | 1.500 | O volume acompanha o tamanho da equipe. O banco controla novas ativações por empresa, preservando o histórico. |
| Cadastro, atendimentos e histórico | Sim | Sim | Sim | Escrita exige plano válido e permissão da operação. |
| Novos orçamentos por mês | 30 | 100 | Sem cota | Conta a primeira gravação, inclusive de rascunho ou cópia independente. Edição e revisão do mesmo número não contam. |
| Novos links por mês | 10 | 50 | Sem cota | Cada token gerado conta, inclusive substituição e novo link para assinatura presencial. Copiar, abrir e reenviar o mesmo endereço não contam. |
| Fotos por orçamento | 3 | 5 | 5 | Fotos anteriores acima do limite podem ser mantidas ou removidas. |
| Custos e lucro | Não | Sim | Sim | Os dados ficam ocultos e preservados no Individual e voltam após upgrade. |
| Fotos, assinatura, PDF, impressão e compartilhamento | Sim | Sim | Sim | Mantêm o fluxo de entrega do orçamento. O servidor restringe o acesso aos documentos e arquivos de origem. |
| Aprovação por link pelo proprietário | Sim | Sim | Sim | O profissional autônomo mantém a aprovação. O servidor valida a emissão e o token de consulta. |
| Permissões individuais de CRM e orçamentos | — | Sim | Sim | A equipe pode dividir o trabalho. O proprietário administra vínculos em `team_command`. |
| Delegar geração e revogação de links a funcionários | — | — | Sim | A empresa pode distribuir o envio. `quote_command` verifica o plano e a permissão individual. |
| Sessões por pessoa | 2 | 2 | 2 | Mesmo controle de segurança para todos, independentemente das vagas. |

Desde a migração 20261230000300_quote_quotas.sql, a empresa compartilha o consumo entre usuários. O banco conta o mês civil de America/Sao_Paulo, incluindo criações anteriores no mesmo mês. Arquivar, cancelar ou revogar não devolve cotas. A mudança de plano conserva o consumo e o histórico. O legado basic segue os limites do Individual. A consulta quote_usage exige vínculo ativo. Para voltar a interface, mantenha os dados e a função de controle no banco.

A fonte de contratação é `public.plan_catalog`. O espelho em `src/config/plans.js` serve à apresentação e à conferência do Pix. Ao alterar o catálogo, faça uma nova migração, atualize o espelho e rode `tests/plans.test.mjs`. A escolha salva pelo navegador não concede direitos.

## Acessos e equipes

- O proprietário administra plano, configurações e equipe. Convites reservam uma vaga por 48 horas. Entregue o código por canal privado. O banco guarda o resumo SHA-256. O convidado entra com o e-mail confirmado correspondente e aceita o código antes de criar outra empresa.
- O funcionário ativo tem acesso de leitura ao cadastro e aos atendimentos da empresa. A permissão de CRM libera cadastro e edição. Exclusões permanentes são reservadas ao proprietário. A permissão de orçamentos permite preparar e emitir documentos próprios e consultar documentos emitidos. Rascunhos de outros autores e seus custos internos não são compartilhados. Criar uma nova versão permanece com o proprietário.
- Revogar um convite libera sua vaga. Remover uma pessoa encerra o vínculo ativo e mantém o histórico. A administração de equipe e a mudança de plano usam uma trava transacional por empresa.
- `register_session` conserva as duas sessões mais recentes por usuário. `session_allowed` verifica identidade, sessão do Auth e revogação local. `account_devices` gerencia os acessos ao aplicativo. Dois navegadores podem contar como duas sessões no mesmo aparelho. Revogar no aplicativo não encerra por si só a sessão no provedor de identidade.

## Pagamento e mudanças

O Pix é avulso, com renovação manual. A empresa nova começa inativa. O proprietário solicita o plano por `POST /pagamentos/pix` com autenticação e `Idempotency-Key` UUID. Reutilize a chave ao repetir a mesma tentativa. A reserva dura 30 minutos e o banco admite até seis novas reservas por hora, empresa e ambiente.

O servidor consulta o provedor e confere a transação. A atualização de status aciona `sync_plan_pix`. Somente a aprovação de uma cobrança de plano em produção concede um mês de calendário, contado da ativação ou do fim do saldo vigente, o que ocorrer depois. O sandbox não concede acesso. Estorno ou cancelamento exige reconciliar a cobertura restante. Pagamentos antigos sem plano não ativam novas assinaturas.

A troca de plano fica disponível após o período pago, sem crédito proporcional automático. Antes de reduzir vagas, o proprietário deve escolher quem permanece e revogar convites excedentes. Nenhum cliente é apagado para caber no novo limite. Se necessário, arquive clientes para voltar a ativar cadastros. A mudança não invalida decisões de orçamento. Links já enviados seguem as regras de validade e revogação do próprio documento.

Contratos legados `basic` com estado `beta` ou `active` preservam o acesso. Contrato ativo sem término definido exige revisão antes da nova cobrança. Em caso de pagamento aprovado com conciliação pendente, confira referência, vagas, período, plano, valor e status diretamente no provedor antes de reprocessar. Não cobre novamente.

## Homologação

Aplique apenas as versões faltantes em ordem, após conferir o histórico anterior em `supabase/migrations`.

1. `20261229000100_quote_sharing.sql` preserva a base da aprovação digital.
2. `20261230000000_sessions.sql` registra as sessões existentes e mantém as duas mais recentes.
3. `20261230000100_plans.sql` cria catálogo, permissões, convites e eventos.
4. `20261230000150_team_quotes.sql` adapta a autorização de orçamentos.
5. `20261230000200_billing.sql` associa cobranças e períodos de acesso.

Execute em ambiente isolado com dados fictícios. Os comandos abaixo são instruções de validação, sem presumir aprovação.

```sh
npm ci
npm run lint
npm test
node --test tests/*.test.mjs
node tests/capacity.mjs
npm run build
npm run test:e2e
```

A capacidade em PGlite usa uma conexão. Não mede concorrência real nem dimensiona a hospedagem. Em homologação com Auth e PostgreSQL reais, confira disputas pela última vaga, aceites simultâneos, sessão revogada, separação entre empresas, renovação repetida e estorno. Valide Pix em sandbox, aprovação pública, PDF e integração com WhatsApp antes de liberar a venda.

## Referências técnicas

- [Supabase Auth — sessões e identificação pelo JWT](https://supabase.com/docs/guides/auth/sessions)
- [PostgreSQL — travas transacionais e advisory locks](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)
