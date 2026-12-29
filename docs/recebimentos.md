# Recebimento de mensalidades

O MeuCliente 2.0 usa Pix avulso pelo Mercado Pago. Cada mês exige uma nova autorização de pagamento pelo cliente. Consulte os [planos e preços](planos.md) e as [instruções de homologação do Pix](mercadopago.md).

## Antes de aceitar pagamentos

1. Confirme a titularidade da conta recebedora, as condições de uso comercial da hospedagem, as regras de cancelamento e as obrigações fiscais da operação.
2. Confira no Mercado Pago as tarifas reais, o prazo de disponibilidade do saldo e as regras de estorno e transferência. O preço do plano é bruto. O sistema não calcula o repasse líquido.
3. Valide credenciais de teste, notificações assinadas e tratamento de falhas. A existência de uma aplicação ou credencial de produção não comprova que o site esteja recebendo pagamentos.

## Conciliação

O proprietário escolhe o plano e gera o Pix. Só a confirmação do provedor validada no servidor pode conceder o período pago. A emissão do QR Code ou um comprovante enviado por mensagem não bastam. Não altere a assinatura manualmente para simular um recebimento.

Se o cliente informar pagamento sem liberação, compare a cobrança da empresa, a referência interna, o valor, a moeda e o estado no provedor. Consulte a cobrança autenticada e verifique as entregas pendentes do webhook. Não peça outro pagamento antes de concluir a conciliação. Em caso de estorno, confira a cobertura restante das demais mensalidades.

Pagamentos de assinaturas do MeuCliente são separados de valores de serviços ou orçamentos dos estabelecimentos.
