# E-mails do MeuCliente com Resend

O Supabase Auth continua responsável pela geração dos links e pelo cadastro, reenvio e recuperação. O hook HTTP **Send Email** chama a função Vercel `/api/auth-email`, que exige assinatura do Supabase. A função usa o SDK oficial do Resend. A confirmação de cadastro também dá boas-vindas. Um reenvio legítimo com token novo pode gerar outro e-mail e retentativas com o mesmo token usam a mesma chave de idempotência do Resend, válida por 24 horas.

## Configuração pelo celular

1. No [Resend](https://resend.com/api-keys), entre na conta e confira o endereço do titular nas configurações. Para testar com `onboarding@resend.dev`, use o próprio e-mail cadastrado no Resend. Crie uma chave **Sending access** em **API Keys** e guarde-a diretamente no painel da Vercel.
2. No [Supabase → Authentication → Hooks](https://supabase.com/dashboard/project/janognvcfnjwurtqccce/auth/hooks), selecione **Send Email → HTTP** e gere o segredo. Use `https://meucliente-beta.vercel.app/api/auth-email` como URL. Copie o segredo completo, incluindo `v1,whsec_`. Deixe o hook desativado até a função estar publicada com as variáveis. Se o formulário exigir salvar e ativar na mesma operação, gere o valor primeiro, configure a Vercel com ele e só então salve o hook.
3. Na [Vercel](https://vercel.com/dashboard), abra o projeto MeuCliente e vá a **Settings → Environment Variables**. Se o menu estiver oculto no celular, habilite **Site para computador** no navegador. Selecione **Production** para o projeto de produção e registre as variáveis abaixo. Em **Deployments**, use **Redeploy** no deploy da revisão que contém a função.
4. Em **Authentication → URL Configuration** do Supabase, mantenha a Site URL da aplicação e as URLs autorizadas `https://meucliente-beta.vercel.app/confirmar` e `https://meucliente-beta.vercel.app/redefinir`. Desative click tracking do remetente no Resend. Ative o hook no ambiente de teste e confira **Resend → Emails** e a caixa de entrada. Use a mesma origem e o mesmo navegador que iniciou a solicitação ao abrir o link PKCE. Para a conta já confirmada, teste recuperação em `/recuperar`. Para testar cadastro e reenvio use uma conta nova e um destinatário permitido pelo remetente.

| Variável na Vercel | Valor |
| --- | --- |
| `RESEND_API_KEY` | Chave **Sending access**, como **Secret** |
| `SUPABASE_SEND_EMAIL_HOOK_SECRET` | Segredo gerado no Supabase, como **Secret** |
| `AUTH_EMAIL_APP_ORIGIN` | `https://meucliente-beta.vercel.app` em produção |
| `RESEND_FROM_EMAIL` | `Arthur <onboarding@resend.dev>` para teste, ou um endereço de domínio verificado |
| `RESEND_TEST_RECIPIENT` | E-mail do titular do Resend. Use `kingarthurgg777@gmail.com` somente se for o endereço cadastrado nessa conta |
| `RESEND_SIGNUP_TEMPLATE_ID` | ID do template publicado de boas-vindas e confirmação, opcional |
| `RESEND_RECOVERY_TEMPLATE_ID` | ID do template publicado de recuperação, opcional |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Configuração pública existente do Supabase |

Para publicar templates no painel do Resend, crie dois templates em **Templates → Create template**. Inclua uma variável de texto `ACTION_URL` em cada um e configure o botão com essa variável (`{{{ACTION_URL}}}` no HTML). Use o conteúdo em português de `api/auth-email.js` como base, publique e cadastre cada ID na Vercel. Sem IDs, a função usa as versões em HTML e texto incluídas no código.

O hook substitui o envio atual dos e-mails do Supabase. O remetente de teste restringe a entrega à conta do titular e pode interromper o cadastro de outras pessoas. Para manter o site público disponível aos demais, teste em um projeto Supabase separado ou verifique um domínio no Resend e use um remetente desse domínio antes de ativar o hook no Supabase de produção. O hook atende os eventos atuais de cadastro e recuperação. Se habilitar novos tipos de e-mail de Auth, confira o suporte antes de ativá-los. Se precisar restaurar o transporte anterior, desative **Send Email Hook**.

## Ferramentas de desenvolvimento

```sh
codex mcp add resend --url https://mcp.resend.com/mcp
codex mcp login resend
npx skills add resend/resend-skills
```

Autorize o Resend no navegador se o Codex abrir o fluxo OAuth. Esses comandos rodam em um terminal com Codex CLI e Node.js. A configuração do envio pelo celular usa os painéis acima.
