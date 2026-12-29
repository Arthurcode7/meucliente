# MeuCliente

CRM em português brasileiro para pequenos negócios. [Planos mensais](docs/planos.md) Individual (R$ 9,90), Profissional (R$ 14,90) e Empresarial (R$ 19,90). Consulte as [condições de publicação](docs/publicacao-2.md) antes de ativar a cobrança.

## Instalação como aplicativo

Em **Configurações → Instalar MeuCliente**, siga a orientação do navegador. No iPhone, use o Safari e **Compartilhar → Adicionar à Tela de Início**. A instalação abre `/app` e exige HTTPS ou localhost. Em algumas plataformas, o aplicativo usa uma sessão independente e pode pedir login novamente. O atalho é ocultado no modo independente e quando o navegador informa que já está instalado.

O build gera `sw.js` com a lista de arquivos públicos e uma versão por conteúdo. Ele salva apenas recursos utilizados da lista, sem páginas, APIs, links de aprovação ou arquivos privados. O navegador verifica atualizações ao carregar a página, descarta o cache antigo e usa a versão nova na próxima navegação completa. Uma aba aberta não é recarregada à força durante uma edição. Sem rede, o sistema avisa que é preciso reconectar. Execute `node tests/pwa.mjs` depois de `npm run build` com Chromium instalado para validar o manifesto, a troca de cache e a mensagem offline.

O preço de novas cobranças Pix vem de `planPriceCents` em `src/utils/data.js`. A reconciliação usa o valor gravado na transação original. Alterar a configuração não ativa pagamentos nem migra contratos.

O [guia de orçamentos](docs/orcamentos.md) explica como ativar a função de servidor, aplicar a migração, criar propostas em uma página, compartilhar e assinar. A chave privada do Supabase deve ficar exclusivamente no servidor.

O backend de pagamentos está documentado no [guia do Mercado Pago via Pix](docs/mercadopago.md).

## Stack e arquitetura

A interface usa HTML semântico, JavaScript com ES Modules, Vite, Tailwind CSS e Lucide Icons. A Vercel serve os arquivos estáticos e hospeda a função de e-mail. O navegador usa o SDK oficial do Supabase para autenticação e operações no banco. Consultas e RPCs compartilham a camada de serviços. O PostgreSQL aplica autorização em todas as tabelas privadas por Row Level Security (RLS) e garante integridade entre entidades da mesma empresa com chaves estrangeiras compostas.

A configuração inicial, a gravação de cliente com campos e tags e a atualização conjunta de perfil e empresa são operações transacionais no banco. O onboarding é idempotente por responsável. O registro do plano é criada pela mesma transação, tem configuração por empresa e não pode ser alterada pelo cliente. A contagem de clientes ativos é aplicada no banco tanto no cadastro quanto na restauração.

- `src/pages/` contém landing page, autenticação, onboarding, painel, clientes, atendimentos e configurações.
- `src/main.js` gerencia navegação, proteção das rotas e ciclo de sessão.
- `src/components/`, `src/utils/` e `src/styles/` reúnem componentes, formatação, validação e identidade visual.
- `src/services/supabase.js` inicializa o cliente e traduz erros em mensagens seguras.
- `supabase/migrations/` define esquema, RLS, funções e permissões.
- `tests/` e `supabase/tests/` contêm verificações unitárias, cenários PostgreSQL e testes de navegador.

## Desenvolvimento local

Instale Node.js 22.13 ou uma versão LTS posterior, npm e Git. Use Docker e o Supabase CLI para exercer autenticação e persistência localmente, ou conecte um projeto Supabase remoto de desenvolvimento.

Execute os comandos na raiz do projeto.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Abra `http://localhost:5173`. Sem Supabase configurado, a landing page funciona e as rotas de autenticação e CRM mostram a configuração pendente.

### Supabase local

1. Instale o [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) e inicie o Docker.
2. Execute `supabase start` na raiz do projeto. O CLI usa `supabase/config.toml` e aplica as migrations. Em um banco **local descartável**, `supabase db reset --local` recria a base e reaplica a migration. Esse comando apaga os dados da base local.
3. Use a URL API local e a **Publishable key** exibidas por `supabase status`. Use uma versão recente do CLI que emita a chave com prefixo `sb_publishable_`.
4. Preencha `.env.local` e reinicie o Vite.

```dotenv
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_PUBLISHABLE_KEY=
```

O painel de e-mails de teste fica em `http://127.0.0.1:54324`. Use o mesmo endereço da aplicação desde o cadastro até abrir o link de confirmação para preservar o verificador PKCE.

### Supabase remoto

1. Crie um projeto Supabase para desenvolvimento. Em **Connect** ou **Settings → API Keys**, copie a URL e a chave pública **Publishable** para as duas variáveis acima.
2. Execute `supabase login`, depois `supabase link --project-ref SUA_REFERENCIA`. Confira o projeto de destino e execute `supabase db push` a partir deste repositório.
3. Em **Authentication → Providers → Email**, habilite cadastro por e-mail e confirmação de e-mail. Configure senha mínima de oito caracteres.
4. Em **Authentication → URL Configuration**, defina **Site URL** para a origem principal da aplicação. Em **Redirect URLs**, adicione cada origem autorizada com os caminhos exatos `/confirmar` e `/redefinir`, incluindo `http://localhost:5173` para uso local. Configure também a origem autenticada da prévia se quiser usar Supabase nela.
5. Para os modelos padrão de confirmação e recuperação, mantenha o link `{{ .ConfirmationURL }}`. Abra o link no navegador em que iniciou o fluxo, pois o SDK guarda o verificador PKCE nesse navegador.
6. Se precisar suportar fluxos entre dispositivos, use modelos com `token_hash`, mantendo a lista de origens permitidas. Com `RedirectTo` apontando para as URLs exatas configuradas acima, o link de confirmação pode usar `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email` e o de recuperação, `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery`. Valide ambos e use URLs HTTPS. Provedores de e-mail que pré-abrem links podem consumir tokens de uso único.
7. Para entrega pelo Resend, siga o [guia de configuração de e-mails](docs/resend.md).

As variáveis `VITE_*` fazem parte do build público. Use apenas a chave **Publishable**. A aplicação aceita instalações locais em loopback por HTTP e projetos remotos por HTTPS. O arquivo `.env.local` está ignorado pelo Git.

## Uso

- Crie uma conta, confirme o e-mail e configure a empresa. O segmento oferece campos sugeridos que podem ser editados ou desmarcados antes da confirmação.
- Cadastre clientes, pesquise por nome, telefone, e-mail ou tag e organize os registros com filtros, ordenação e paginação. Use `+` ou `00` para indicar números internacionais. Números de 10 ou 11 dígitos sem prefixo são interpretados como brasileiros.
- No perfil, consulte dados, tags e histórico, registre atendimentos e abra conversas pelo WhatsApp. O arquivamento mantém o histórico e libera espaço no limite de clientes ativos.
- Nas configurações, gerencie perfil, empresa, tema, tags e campos. Desative campos para manter valores históricos. O tipo de um campo é fixo após a criação. Quando um tipo diferente for necessário, crie outro campo e desative o anterior.
- O responsável exporta clientes ativos e arquivados, incluindo tags e campos inativos. O CSV usa UTF-8 com BOM, delimitador de ponto e vírgula e proteção contra fórmulas em planilhas.
- A exclusão de um cliente remove seus dados associados. A exclusão da conta exige digitar `EXCLUIR` e remove as empresas de que o usuário é titular e os registros vinculados. Uma conta colaboradora perde o vínculo sem excluir a empresa de outro titular.

## Testes e build

```sh
npm run lint
npm test
npm run test:db
npx playwright install chromium
npm run test:e2e
npm run build
npm run preview
```

`npm test` cobre formatação, escape, telefones, decimais, CSV e a condição de entrada em rotas privadas. `npm run test:db` aplica a migration em PostgreSQL local via PGlite e executa operações sob os papéis `anon` e `authenticated`, com duas empresas e um colaborador. A fixture emula apenas o contexto SQL de identidade fornecido pelo Supabase. Esse teste não valida emissão de JWT, PostgREST ou entrega de e-mail.

Playwright cobre a landing page e as rotas de entrada. Para executar também o cenário com Auth e API reais, inicie o Supabase local com Mailpit, configure a chave pública local em `.env.local` e execute o comando abaixo.

```sh
MEUCLIENTE_TEST_SUPABASE=1 npm run test:e2e
```

Esse cenário usa exclusivamente a API local em `127.0.0.1:54321`, gera um endereço fictício e acessa o Mailpit em `127.0.0.1:54324`. Se a máquina já tem Chromium, é possível definir `MEUCLIENTE_CHROMIUM=/caminho/para/chromium` para usar essa instalação.

### Testes da versão 2.0

O cadastro de novas empresas começa inativo. Para a suíte completa, utilize exclusivamente um PostgreSQL descartável chamado `qa_v2` com Auth local. Depois das migrações aplique `supabase/tests/local-plans.sql` somente nesse banco. Essa fixture habilita empresas fictícias e nunca deve ser publicada. O fluxo de orçamentos exige também o backend local configurado conforme [orçamentos](docs/orcamentos.md).

Para incluir o cenário de 300 clientes use `ENV=staging TEST_ACCOUNT=true MEUCLIENTE_TEST_SUPABASE=1 npm run test:e2e`. Para testar capacidade sem serviços externos use `node tests/capacity.mjs`. Veja [resultados e pendências](docs/entrega-2.md).

## Hospedagem na Cloudflare

O comando `npm run build:cloudflare` valida o build e o empacotamento do Worker. Consulte o [guia da Cloudflare](docs/cloudflare.md) para verificar o que está publicado e o [roteiro da versão 2.0](docs/publicacao-2.md) para preparar banco, Auth, orçamentos e Pix.

## Fallback na Vercel

1. Após autorização de publicação, importe o repositório GitHub na Vercel. Use **Vite**, comando `npm run build` e saída `dist`.
2. Defina `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` para cada ambiente e inclua suas origens no Supabase Auth. Crie novo build sempre que trocar essas variáveis.
3. O `vercel.json` configura fallback para navegação direta e cabeçalhos de segurança. A CSP permite conexões com `*.supabase.co`. Se o backend usar domínio personalizado, inclua apenas o host autorizado em `connect-src`.
4. Antes de compartilhar a URL, teste cadastro, confirmação, recuperação, logout, isolamento, exclusão e download CSV no ambiente de destino. Revise documentos legais, SMTP, retenção e backups.

## Limitações e próximos passos

- O dashboard calcula novos clientes pelo relógio local e clientes atendidos nos últimos 30 dias pelo calendário do banco. O histórico recente de atividades reúne cadastros de clientes e registros de atendimentos.
- A versão 2.0 inclui os planos Individual (R$ 9,90), Profissional (R$ 14,90) e Empresarial (R$ 19,90), com permissões por equipe. A disponibilidade em produção depende da homologação descrita acima.
- A busca prioriza simplicidade em volumes pequenos. Para bases grandes, avalie índices de busca textual, paginação por cursor e exportação em lotes. A exportação atual gera um arquivo em memória e inclui todos os clientes da empresa, inclusive arquivados.
- A exclusão é aplicada ao banco operacional. Políticas de retenção de backups, contato do operador e procedimento de atendimento a titulares precisam ser definidos antes do lançamento.
- Aviso de privacidade e termos de uso são modelos iniciais. Evite armazenar documentos pessoais, informações médicas ou outros dados sensíveis nos campos personalizados.
- Antes do lançamento, valide Auth e RLS com o Supabase real, revise entrega e recuperação de e-mail e faça uma revisão de desempenho e acessibilidade. Uma integração de cobrança futura deve atualizar a assinatura somente por um ambiente confiável.
