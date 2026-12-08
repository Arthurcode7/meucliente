# Como receber pelas assinaturas do MeuCliente

A landing apresenta R$ 9,90 mensais como preço previsto. O beta continua gratuito. Quando a cobrança for ativada, o cliente pagará pelo checkout do provedor. O provedor descontará as tarifas aplicáveis e disponibilizará o saldo para repasse à conta bancária cadastrada. Prazo de repasse, descontos, estornos e contestações dependem do contrato com o provedor.

## Escolha do provedor

| Provedor | Quando avaliar |
| --- | --- |
| Stripe Billing com Checkout | Se a prioridade for começar com cartão recorrente e usar um portal hospedado para atualizar o pagamento e cancelar. [Stripe Billing](https://stripe.com/br/billing) |
| Asaas | Se a prioridade for oferecer meios de cobrança comuns no Brasil. Confira quais modalidades de Pix e boleto estão disponíveis para sua conta, como o cliente autoriza recorrência e quando o saldo fica disponível. [Asaas](https://www.asaas.com/) |

Para começar com o menor número de etapas no produto, vale testar cartão recorrente com checkout hospedado. Se seus clientes pedirem Pix, confirme se a modalidade escolhida permite autorização automática ou se exige que o cliente pague uma nova cobrança a cada mês.

Compare o custo efetivo sobre R$ 9,90, incluindo tarifa fixa, percentual, recorrência, antecipação e eventuais estornos. Por exemplo, uma **tarifa hipotética** de R$ 0,50 mais 4% deixaria cerca de **R$ 9,00 por mensalidade**, antes de impostos e outros custos. Use as tarifas reais da sua conta para decidir. Confirme com seu contador a documentação fiscal aplicável à operação.

## Integração futura

1. Cadastre sua operação e a conta bancária no painel do provedor. Configure o plano mensal em reais e teste com as credenciais de sandbox.
2. Crie uma função de backend que valide a sessão Supabase e confira se a pessoa é responsável pela empresa antes de criar o checkout. O servidor define o preço e associa a assinatura à empresa. O formulário de pagamento fica no provedor.
3. Receba os webhooks em uma função de backend, valide a assinatura ou credencial do provedor e processe cada evento uma única vez. Atualize a tabela `subscriptions` no servidor. O retorno do usuário ao site após o checkout serve apenas para mostrar o estado da cobrança.
4. Teste pagamentos aprovados, atrasos, renovação, duplicação de eventos e cancelamentos. Defina a política de acesso durante atrasos e retenha a opção de exportar os dados da empresa.
5. Valide as condições de cobrança e cancelamento antes de ativar o botão de assinatura e o ambiente de produção.

As chaves secretas do provedor ficam no backend. A cobrança ainda não foi ativada no MeuCliente.
