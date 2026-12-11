# Mercado Pago via Pix

O MeuCliente prepara uma cobrança avulsa de R$ 5,90 pelo plano Básico. Cada cobrança tem validade solicitada de 24 horas. O saldo e os estados do pagamento são consultados no Mercado Pago. O plano e o acesso ao CRM continuam com as regras atuais. Checkout na interface, renovação mensal, ativação de benefícios e bloqueio de acesso exigem uma etapa de produto separada.

## Variáveis na Vercel

Na Vercel, acesse **MeuCliente → Settings → Environment Variables**. Copie a lista de nomes de `.env.example`. Em desenvolvimento, use um `.env.local` ignorado pelo Git.

| Variável | Uso |
| --- | --- |
| `MERCADO_PAGO_MODE` | Ausente ou `off` desativa os endpoints. `sandbox` vale em Development/Preview com credenciais de teste. `production` só vale em um deploy de produção. |
| `MERCADO_PAGO_ACCESS_TOKEN` | Access Token da mesma aplicação Mercado Pago que receberá o Pix. Configure como segredo. |
| `MERCADO_PAGO_WEBHOOK_SECRET` | Assinatura secreta da configuração de Webhooks dessa aplicação e ambiente. Configure como segredo. |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave legada `service_role` do Supabase correspondente à URL. Configure como segredo de servidor. |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | URL e chave pública existentes do Supabase. |
| `MERCADO_PAGO_PUBLIC_KEY`, `MERCADO_PAGO_CLIENT_ID`, `MERCADO_PAGO_CLIENT_SECRET` | Reservadas. O Pix server-to-server usa o Access Token e a assinatura do webhook. |

## Validar em sandbox

1. Crie uma aplicação de Checkout Transparente no painel de desenvolvedores do Mercado Pago. Abra **Credenciais de teste** e use o Access Token de teste `TEST-…` no Preview. Use uma conta compradora de teste do Mercado Pago e uma conta fictícia no MeuCliente.
2. Aplique a migração `20261210235727_mercado_pago_pix.sql` no Supabase de teste (`supabase db push` com o projeto de teste vinculado). Configure no Preview as variáveis desse mesmo projeto, o token de teste, o segredo e `MERCADO_PAGO_MODE=sandbox`. Faça um novo deploy de Preview.
3. No painel da aplicação Mercado Pago, configure **Webhooks → modo de teste → Pagamentos** com a URL HTTPS pública de Preview terminando em `/webhooks/mercadopago`. O provedor precisa conseguir acessar a rota sem login da Vercel. Mantenha as credenciais e o banco de teste separados de Production.
4. Faça login no MeuCliente, com e-mail confirmado, e conclua o cadastro da empresa. Use o access token da sessão Supabase como `Authorization: Bearer …` em um cliente HTTP e gere um UUID para o cabeçalho `Idempotency-Key`. Envie `POST /pagamentos/pix`. Confira `id`, `amountCents` (590) e, enquanto houver Pix disponível, `pix.copyPaste` e `pix.qrCodeBase64`. Reuse o UUID para repetir a mesma operação. Evite colar o token da sessão em mensagens, logs ou histórico compartilhado.
5. Consulte `GET /pagamentos/:id` autenticado com o ID interno devolvido pelo POST. Use o simulador de Webhooks para validar a entrega assinada e siga o fluxo de pagamento Pix de teste disponibilizado pelo Mercado Pago para verificar a confirmação. Uma notificação simulada sem um ID de pagamento que exista na API valida somente o recebimento e a assinatura, sem confirmar um pagamento.

## Ativar em produção

Com autorização do responsável, valide primeiro o fluxo em sandbox. Aplique a migração ao Supabase de produção, configure as credenciais de produção e o webhook HTTPS no modo correspondente e finalmente defina `MERCADO_PAGO_MODE=production` na Vercel. Um novo deploy aplica as variáveis. Para suspender novas operações dos endpoints, volte a `off` e faça novo deploy. Cobranças Pix existentes ainda seguem seus prazos no Mercado Pago.

O Supabase de produção registra a migração inicial como `20261208134603_meucliente_initial`. O Git usa `20261207000100_initial`. Compare os históricos antes de usar a CLI em produção. Para implantar este recurso sem alterar o histórico anterior, aplique somente o SQL da migração Pix por meio de uma migração registrada no projeto existente.

## Fluxo e auditoria

- O POST recebe o UUID de idempotência, valida a sessão no Supabase, identifica o responsável pela empresa e usa o preço do plano no servidor. A reserva no banco precede a chamada ao Mercado Pago. Repetições da mesma operação usam o ID da reserva como chave no provedor. Após uma hora, reservas sem ID do provedor exigem conferência pelo suporte antes de repetir a cobrança.
- O GET aceita apenas o ID interno da própria empresa. Ele consulta o provedor e devolve o estado mais recente registrado no banco. Respostas de cobrança pendente incluem o QR Code no POST.
- O webhook verifica HTTPS, HMAC SHA-256 e uma janela de cinco minutos para o timestamp assinado. Identificador e horário do provedor são conferidos pela API. O valor, o meio Pix, a moeda, o ambiente e a referência interna são validados antes de reconciliar. A transação SQL registra o processamento e impede o mesmo evento ou um estado antigo de reaplicar a mudança.
- A função responde HTTP 200 assim que a transação conclui. Erros transitórios retornam 503 para preservar a retentativa do Mercado Pago. Cada chamada ao provedor tem timeout de 3,5 segundos e até uma tentativa adicional quando cabe dentro do orçamento. Em caso de falha no POST, repita com o mesmo UUID.
- Em **Vercel → Runtime Logs**, procure por `Webhook Pix recebido`, `Webhook Pix recusado` ou `Falha no fluxo Pix`. O Supabase guarda a entrega autenticada em `pix_webhook_events`, com uma versão minimizada do payload contendo o ID assinado. O corpo original pode trazer dados pessoais e não é persistido. `processed_at` nulo indica que a entrega aguarda processamento ou falhou. A consulta de status também reconcilia cobranças conhecidas caso uma entrega seja perdida.
- O e-mail confirmado do pagador é usado para emitir a cobrança. Só o servidor consegue acessá-lo na tabela. A exclusão da empresa remove as cobranças locais e preserva a auditoria técnica com a referência interna desvinculada.
- O rollback em `supabase/rollbacks/mercado_pago_pix.sql` remove as duas tabelas e a função. Antes de executar, desligue a integração e preserve os registros necessários. Em banco versionado, aplique o rollback como migração corretiva.

[Documentação do Pix](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-via-payments/payment-methods/pix) · [Webhooks e assinatura](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-via-payments/notifications)
