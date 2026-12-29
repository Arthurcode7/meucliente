# Mercado Pago via Pix

O MeuCliente 2.0 gera um Pix por mensalidade, válido por 30 minutos. O proprietário renova manualmente. Veja a [matriz de planos e regras de acesso](planos.md). A disponibilidade real depende da publicação, das credenciais e da validação da conta comercial.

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
2. Aplique as migrações faltantes em ordem no Supabase de teste, incluindo a base `20261210235727_mercado_pago_pix.sql` e as migrações de [planos](planos.md) até `20261230000200_billing.sql`. Configure no Preview as variáveis desse projeto, o token de teste, o segredo e `MERCADO_PAGO_MODE=sandbox`. Faça um novo deploy de Preview.
3. No painel da aplicação Mercado Pago, configure **Webhooks → modo de teste → Pagamentos** com a URL HTTPS pública de Preview terminando em `/webhooks/mercadopago`. O provedor precisa conseguir acessar a rota sem login da Vercel. Mantenha as credenciais e o banco de teste separados de Production.
4. Entre como proprietário com e-mail confirmado, sessão registrada e cadastro da empresa concluído. Envie `POST /pagamentos/pix` com `Authorization: Bearer …`, `Content-Type: application/json`, `Idempotency-Key` UUID e somente `{"plan":"individual"}` no corpo. Confira `id`, `plan`, `mode`, `amountCents` e, enquanto houver Pix disponível, `pix.copyPaste` e `pix.qrCodeBase64`. Os valores para `individual`, `professional` e `business` são 990, 1490 e 1990 centavos. Reutilize o UUID na mesma operação. Nunca registre tokens ou QR Codes em logs.
5. Consulte `GET /pagamentos/:id` autenticado com o ID interno devolvido pelo POST. Use o simulador de Webhooks para validar a entrega assinada e siga o fluxo de pagamento Pix de teste disponibilizado pelo Mercado Pago para verificar a confirmação. Uma notificação simulada sem um ID de pagamento que exista na API valida somente o recebimento e a assinatura, sem confirmar um pagamento. O sandbox não libera benefícios pagos. Teste a concessão e a reversão em banco local com dados sintéticos.

## Ativar em produção

Siga os [critérios de publicação](publicacao-2.md), valide o sandbox e confirme a autorização comercial antes de configurar credenciais e webhook HTTPS de produção. Defina `MERCADO_PAGO_MODE=production` no ambiente de produção da Vercel e publique a versão homologada. O modo `off` desativa também consultas e webhooks, sem cancelar cobranças existentes. Para pausar vendas mantendo a conciliação, interrompa apenas a emissão de novos Pix. Reconcilie eventos perdidos após indisponibilidades.

Confira a divergência histórica entre `20261208134603_meucliente_initial` no registro anterior de produção e `20261207000100_initial` no Git. Compare os históricos atuais e aplique somente as versões faltantes. Não repita a criação da base.

## Fluxo e auditoria

- O POST recebe o UUID de idempotência, valida a sessão no Supabase, identifica o responsável pela empresa e usa o preço do plano no servidor. A reserva no banco precede a chamada ao Mercado Pago. Repetições da mesma operação usam o ID da reserva como chave no provedor. Reservas expiradas sem identificador externo retornam conflito ao repetir a chave. Se houver dúvida sobre pagamento, confira o provedor antes de emitir outra cobrança.
- O GET aceita apenas o ID interno da própria empresa. Ele consulta o provedor e devolve o estado mais recente registrado no banco. Respostas de cobrança pendente incluem o QR Code no POST.
- O webhook verifica HTTPS, HMAC SHA-256 e uma janela de cinco minutos para o timestamp assinado. Identificador e horário do provedor são conferidos pela API. O valor, o meio Pix, a moeda, o ambiente e a referência interna são validados antes de reconciliar. A transação SQL registra o processamento e impede o mesmo evento ou um estado antigo de reaplicar a mudança.
- A função responde HTTP 200 assim que a transação conclui. Erros transitórios retornam 503 para preservar a retentativa do Mercado Pago. Cada chamada ao provedor tem timeout de 3,5 segundos e até uma tentativa adicional quando cabe dentro do orçamento. Em caso de falha no POST, repita com o mesmo UUID.
- Em **Vercel → Runtime Logs**, procure por `Webhook Pix recebido`, `Webhook Pix recusado` ou `Falha no fluxo Pix`. O Supabase guarda a entrega autenticada em `pix_webhook_events`, com uma versão minimizada do payload contendo o ID assinado. O corpo original pode trazer dados pessoais e não é persistido. `processed_at` nulo indica que a entrega aguarda processamento ou falhou. A consulta de status também reconcilia cobranças conhecidas caso uma entrega seja perdida.
- O e-mail confirmado do pagador é usado para emitir a cobrança. Só o servidor consegue acessá-lo na tabela. A exclusão da empresa remove as cobranças locais e preserva a auditoria técnica com a referência interna desvinculada.
- O script legado `supabase/rollbacks/mercado_pago_pix.sql` exclui registros e não cobre as dependências da versão 2.0. Não o execute na base comercial. Siga o procedimento de recuperação sem perda de histórico.

[Documentação do Pix](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-via-payments/payment-methods/pix) · [Webhooks e assinatura](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-via-payments/notifications)
