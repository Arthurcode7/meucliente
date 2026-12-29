# MeuCliente 2.0 — publicação e recuperação

## Situação verificada

- A equipe Arthur usa o plano Hobby. Os [termos da Vercel](https://vercel.com/legal/terms) restringem esse plano a uso pessoal ou não comercial. A venda de assinaturas fica bloqueada até o proprietário viabilizar uma hospedagem compatível e autorizar eventuais custos.
- A função Supabase `quotes` está ativa na versão 9, com `verify_jwt=false` para a página pública. Esse metadado não confirma equivalência com o código local. O histórico remoto de migrações falhou por tempo esgotado. Confirmar disponibilidade e reconciliar versões antes de qualquer escrita.
- Sem publicação, aplicação de migrações remotas ou alteração de credenciais nesta verificação. Evite enviar commits a branches com publicação automática enquanto houver bloqueios.

## Homologação isolada

1. Use Supabase local e Mailpit com credenciais próprias de teste e dados fictícios. Não reutilize credenciais de produção. Confirme a presença das colunas de `auth.sessions` usadas pela migração de sessões, da função `auth.jwt()` e da extensão necessária às migrações anteriores.
2. Aplique o histórico local por ordem de versão. Valide instalação nova e evolução de um esquema legado. Inclua a migração de compartilhamento antes das de sessões, planos, permissões de orçamentos e Pix. Não execute a fixture de testes em um projeto remoto.
3. Rode `npm ci`, `npm run lint`, `npm test`, `npm run test:db`, `node --test tests/*.test.mjs`, `npm run build` e o Playwright com Auth local conforme README. Confirme que os testes essenciais não foram ignorados. Valide sessões, equipes, orçamentos, histórico legado e downgrade sem exclusões.
4. Confira o modo sandbox do Mercado Pago, assinatura do webhook e conciliação de status. Testes com respostas simuladas não comprovam recebimento. O preview estático do Vite não executa as funções da Vercel. Use ambiente integrado com as funções de servidor e segredos exclusivamente de teste. Confira CSP e origens permitidas para o projeto de homologação.

## Publicação condicionada à aprovação técnica

1. Confirme plano de hospedagem, projeto, commit, diferenças de esquema, disponibilidade e titularidade das credenciais. Registre versões anteriores do frontend, funções, políticas e configuração. Faça backup criptografado dos dados e esquema e ensaie restauração em ambiente separado. Confira cobertura de Auth e arquivos no processo disponível. Não presuma que há recuperação ponto a ponto.
2. Pause novas contratações e mudanças de equipe durante a janela. Preserve o recebimento de eventos financeiros para reconciliação. Aplique somente migrações faltantes já validadas, em ordem, verificando permissões e contagens agregadas a cada etapa. Não reaplique a migration inicial.
3. Atualize a função `quotes` conforme `docs/orcamentos.md`, usando o pacote de `node server/quote-edge.mjs`. Confirme validação da sessão nas ações privadas e do token nas públicas. No servidor Pix, verifique as variáveis de `.env.example` e o HTTPS do webhook. Não exponha chaves privadas em variáveis VITE_*, logs ou mensagens. Não altere a conta comercial sem autorização.
4. Publique o commit homologado, confirme o identificador da versão e verifique página inicial, preços, login, cache, manifest e indisponibilidade controlada de links inválidos. Para testes com escrita use somente homologação. Monitore erros 4xx/5xx, falhas de sessão, eventos pendentes e latência sem registrar corpos, tokens ou dados pessoais. Libere a contratação apenas após validar todos os requisitos.

## Recuperação

Se houver regressão, suspenda novas cobranças e mutações afetadas. Não descarte eventos e não repita pagamentos. Reponha frontend e funções anteriores apenas se compatíveis com o novo esquema e com as restrições de acesso. Nunca reverta uma política para ampliar privilégios ou desative a RLS. Prefira uma migração corretiva aditiva. Concilie cobranças e decisões registradas desde o backup antes de qualquer restauração. Restauração destrutiva requer autorização específica.
