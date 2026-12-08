# Convenções do MeuCliente

- Use português brasileiro na interface e documentação. Mantenha Vite, ES Modules e o SDK oficial do Supabase. Reuse os tokens CSS e componentes existentes.
- Use o roteador em `src/main.js` para páginas privadas. Renderize texto de usuário no DOM com escape de contexto ou `textContent`. Preserve navegação por teclado, foco, feedback de carregamento e tratamento de erros.
- Mantenha o Supabase como fonte dos registros e da sessão. Reserve armazenamento local para preferências e para o fluxo oficial de autenticação do SDK. Nunca coloque chaves secretas em `VITE_*`.
- Adicione alterações de esquema em migrations versionadas. Todo dado de negócio precisa de empresa, RLS e chaves compostas para referências entre entidades. Contratos sem permissão ficam bloqueados por padrão. Funções privilegiadas precisam validar a identidade e a associação, qualificar objetos e restringir execução.
- Preserve as operações atômicas de onboarding, clientes e configurações. Desative campos personalizados com histórico. Envie valores de atendimentos como texto decimal ao PostgreSQL.
- Exercite mudanças com `npm run lint`, `npm test`, `npm run test:db`, `npm run test:e2e` e `npm run build`. Para mudanças de Auth e API, rode o cenário real opt-in em Supabase local. Use somente dados fictícios.
- O ambiente comercial, deploy público e serviços pagos exigem autorização do usuário. Documente configurações externas, testes não executados e limitações conhecidas.
