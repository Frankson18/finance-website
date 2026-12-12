# Stash — finanças pessoais

Monorepo com o app web (Next.js) e a API (Fastify + Prisma + PostgreSQL).

```
finance-website/
├─ apps/web         # Next.js (interface)
├─ apps/api         # Fastify + Prisma (backend)
├─ packages/shared  # tipos e validação (Zod) compartilhados
└─ ui.pen           # design (Pencil)
```

## Funcionalidades
- **Saldos**: planilha de 12 meses com colunas `dia · entradas · saídas · diários · economias · cartão · saldos`.
  - Coluna de saldo com **cor dinâmica** (vermelho → vermelho suave → verde → verde intenso).
  - Check-in do dia, colunas recolhíveis e meses alinhados (31 linhas).
  - No **mobile**, planilha com **troca de coluna** (padrão: saldos).
- **Lançamentos**: título + descrição, valor com **máscara de dinheiro** (estilo caixa registradora), tags, cartão.
  - Vários lançamentos no mesmo dia (selo `N×`), edição clara e exclusão com confirmação.
  - **Recorrência** diária, semanal ou mensal (com “a cada N”), e **parcelamento** no cartão.
  - Excluir “somente esta” ou “toda a série”.
- **Economias**: página com **metas** (criar/editar/excluir), adicionar valores, total guardado, este mês, média e mês a mês (com acumulado).
- **Horizonte**: projeção do saldo futuro com **economias/guardado** por mês e compromissos futuros.
- **Totais**: KPIs, gráfico entradas × saídas, tabela por mês e taxa de economia.
- **Tags**: CRUD com cores e cruzamento de movimentações.
- **Cartões**: cadastro (limite, fechamento, vencimento, cor), fatura por mês e compras.
- **Conta**: dados do usuário, **sair**, sair de todos os dispositivos, saldo inicial, horizonte,
  export/import de dados, troca de senha e **exclusão da conta**.

## Contas (somente e-mail e senha)

O cadastro é feito com **e-mail + senha** (não há login social).

1. **Cadastro** → a API envia um e-mail com um link de confirmação (24 h).
2. **Confirmação** → o link ativa a conta; só então o login é liberado.
3. **Esqueci minha senha** → envia um link (30 min, uso único) para criar outra senha.
   Redefinir a senha encerra todas as sessões e também confirma o e-mail.
4. **Excluir conta** → em *Conta › Excluir conta*, pede a senha e a digitação do e-mail.
   Apaga tudo em cascata (lançamentos, cartões, tags, metas, configurações).

### E-mail (Resend)
Verificação e reset dependem de e-mail. Usamos a **API HTTP da Resend**, que funciona
em hosts que bloqueiam portas SMTP (ex.: Render free). Configure em `apps/api/.env`:

```
RESEND_API_KEY=re_...
MAIL_FROM="Stash <no-reply@seudominio.com>"
```

Crie a conta em https://resend.com, verifique seu domínio e use `MAIL_FROM` com esse
domínio. (Para testar sem domínio, `onboarding@resend.dev` só envia para o e-mail dono da conta.)

Sem a chave em desenvolvimento, o link é impresso no console da API e (com
`NODE_ENV=development`) aparece na própria tela. Em produção o boot falha sem e-mail configurado.

## Pré-requisitos
- Node.js 20+
- Docker (para o PostgreSQL) — ou um Postgres próprio

## Como rodar (dev)

1. Instale as dependências na raiz:
   ```bash
   npm install
   ```
2. Suba o banco e aplique as migrations:
   ```bash
   npm run db:up       # sobe o Postgres no Docker
   npm run db:deploy   # aplica as migrations
   ```
3. Configure o `.env` da API:
   ```bash
   cp apps/api/.env.example apps/api/.env
   ```
4. Em dois terminais:
   ```bash
   npm run api   # API em http://localhost:3333
   npm run dev   # Web em http://localhost:3000
   ```

Abra `http://localhost:3000` e crie sua conta. O Next faz **proxy de `/api/*`** para a API (mesma origem), o que mantém os cookies de sessão como primeira parte. Para parar os servidores: `npm run stop`. Para rodar a API sem watch: `npm run api:once`.

## Scripts
- `npm run api` / `npm run api:once` — API (com/sem watch)
- `npm run dev` — web
- `npm run build` — build do web
- `npm run stop` — para o que estiver nas portas 3000/3333
- `npm run db:up` / `db:down` / `db:deploy` / `db:studio`
- `npm run typecheck -w @stash/web` / `-w @stash/api`
- `npm run lint` — ESLint (flat config)
- `npm test` — testes de validação (node:test + tsx)

## Variáveis
- **Web** (`apps/web/.env`):
  - `API_PROXY_URL` — destino do proxy `/api` → API (padrão `http://localhost:3333`).
  - `NEXT_PUBLIC_API_URL` — opcional; chama a API direto (sem proxy).
  - `NEXT_PUBLIC_CAPTCHA_SITEKEY` — opcional (hCaptcha).
- **API** (`apps/api/.env`) — veja `apps/api/.env.example`:
  - `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `PORT`, `HOST`, `WEB_URL`, `CORS_ORIGIN`
  - `TRUST_PROXY` — hops confiáveis para o IP real (use `1` atrás do proxy do Next; nunca `true`)
  - `ENCRYPTION_KEY` / `ENCRYPTION_KEY_PREVIOUS` (rotação)
  - `RESEND_API_KEY` / `MAIL_FROM` (e-mail via HTTP)
  - `PWNED_CHECK` (`true`/`false`) e `CAPTCHA_SECRET` (opcional)

## Deploy (Vercel + Render + Neon)
Arquitetura: **Vercel** (web) → proxy `/api` → **Render** (API) → **Neon** (Postgres).
Cloudflare na frente do domínio (opcional).

1. **Neon (Postgres)**
   - Crie o projeto e copie as duas URLs: **pooled** (`-pooler`) → `DATABASE_URL`; **direct** → `DIRECT_URL`.
   - Rode as migrations: `DIRECT_URL="postgresql://..." npm run db:deploy`.
   - Crie o papel da aplicação (`scripts/neon-role.sql`, com senha forte) e ajuste `DATABASE_URL` para `stash_app` (pooled).
2. **Render (API)**
   - New → Blueprint (usa `render.yaml`) ou Web Service com o `buildCommand`/`startCommand` do arquivo; health check `/health`.
   - Env: `NODE_ENV=production`, `HOST=0.0.0.0`, `WEB_URL=https://seu-dominio`, `CORS_ORIGIN=https://seu-dominio`,
     `TRUST_PROXY=2`, `DATABASE_URL` (pooled), `DIRECT_URL` (direct), `JWT_SECRET`, `ENCRYPTION_KEY`, `RESEND_API_KEY`, `MAIL_FROM`.
   - Auto-deploy **desligado**; copie o **Deploy Hook**.
   - O free dorme após 15 min (~1 min para acordar); para produção use o plano Starter (US$7).
   - **Sem domínio verificado (teste):** use `MAIL_FROM=Stash <onboarding@resend.dev>` (a Resend só entrega no e-mail da conta) e, para liberar contas sem e-mail, defina `AUTO_VERIFY_EMAILS="*"` (ou uma lista) no Render. Em produção, prefira verificar um domínio.
3. **Vercel (web)**
   - Importe o repositório e defina **Root Directory = `apps/web`** (framework Next.js); a Vercel instala as dependências do workspace na raiz.
   - Env `API_PROXY_URL=https://stash-api.onrender.com` (e `NEXT_PUBLIC_CAPTCHA_SITEKEY` se usar captcha).
   - Deploy automático via integração Git.
4. **Cloudflare (opcional)**: DNS + WAF; aponte o domínio para a Vercel.
5. **Secrets do GitHub** (Settings → Secrets and variables → Actions):
   - `DATABASE_URL` (pooled), `DIRECT_URL` (direct), `RENDER_DEPLOY_HOOK_URL`.
6. **Stash**: PR → **CI** (typecheck, lint, testes, build). Merge na `main` → **Deploy** roda as migrations e dispara o Render; a Vercel publica o web.

## CI/CD
- `.github/workflows/ci.yml`:
  - **verify** (push/PR): `npm ci`, Prisma Client, typecheck (API/Web), lint, testes e build (API/Web).
  - **migrate** + **deploy-api** (só na `main`, após o verify): `prisma migrate deploy` no Neon e dispara o Deploy Hook do Render. O web é publicado pela integração Git da Vercel.
- `render.yaml` — blueprint da API (auto-deploy desligado para o CI controlar migrations → deploy).

## Segurança
- **Autenticação em todas as rotas de dados**: `/api/*` (transactions, cards, tags, goals, settings, import, state) exige sessão; `/api/auth/me`, `/password`, `/logout`, `/logout-all` e `/account` também. Só login, cadastro, recuperação de senha e providers são públicos.
- **Sessão por cookie httpOnly** (`SameSite=Lax`) + **CSRF** (`x-csrf-token`, double-submit). Em produção os cookies usam o prefixo `__Host-` (impede sobrescrita por subdomínio).
- **Revogação de sessão**: o JWT carrega `tokenVersion`, conferido no banco a cada requisição. Trocar/redefinir a senha ou “sair de todos os dispositivos” invalida na hora — um token vazado não sobrevive à troca de senha.
- **Senhas com Argon2id** (hash irreversível; migração automática de bcrypt no login) + **HIBP**.
- **Login sem enumeração**: hash sempre executado (inclusive para e-mails inexistentes), cadastro com resposta genérica e bloqueio que só informa o estado para quem provou saber a senha.
- **Tentativas de login**: 10 erros → bloqueio de 15 min + e-mail de aviso; rate limit por IP (login/cadastro 10/min; recuperação 5/10 min) com `trustProxy` explícito.
- **Tokens de e-mail** guardados apenas como hash SHA-256, de uso único, com expiração e invalidação do anterior.
- **Row Level Security (RLS)** no Postgres em `Transaction`, `Card`, `Tag`, `Goal` e `Settings`. A API conecta como um papel **sem bypass** (`stash_app` em produção, `fluxo_app` no Docker local) e define `app.user_id` por transação — mesmo com um bug na aplicação, um usuário não acessa dados de outro. As migrations usam o dono via `DIRECT_URL`.
- **Criptografia em repouso** dos campos de texto (`title`, `description`) com **AES-256-GCM**, `keyId` versionado, AAD por usuário/campo e suporte a rotação (`ENCRYPTION_KEY_PREVIOUS`). Obrigatória em produção.
- **Validação de entrada com Zod em todas as rotas**, inclusive no `/api/import` (que antes aceitava qualquer JSON): limites de tamanho, números finitos, datas reais e ids únicos.
- **Dinheiro em `NUMERIC(14,2)`** no banco, com arredondamento para centavos nos cálculos do cliente.
- **Backend blindado**: `@fastify/helmet`, limites de corpo (1 MB; 10 MB no import), timeouts, CORS restrito (recusa `*` em produção), JWT HS256 com algoritmo fixado, erros internos ocultos em produção e sem SQL cru.
- **Front-end**: CSP com nonce por requisição (sem `unsafe-inline` para scripts), HSTS, `X-Frame-Options: DENY`, `Referrer-Policy` e `Permissions-Policy`.
- Em produção, `JWT_SECRET`, `ENCRYPTION_KEY`, `RESEND_API_KEY` e `WEB_URL` (https) são validados na inicialização. Para DDoS na borda, use um CDN/WAF (ex.: Cloudflare) na frente do domínio.

## Notas de migração
- **Login com Google foi removido.** Contas antigas criadas apenas com Google não têm senha:
  use **Esqueci minha senha** para definir uma e voltar a entrar.
- A migration `20261105000000_email_verification_and_hardening`:
  - marca as contas existentes como já verificadas;
  - converte valores para `NUMERIC(14,2)`;
  - limpa referências órfãs e cria as FKs de `cardId`/`goalId`;
  - ativa RLS em `Settings`.
- Todas as sessões abertas antes da atualização são invalidadas (o `tokenVersion` entra no payload do JWT): é preciso entrar de novo.

## Tema
- **Escuro (padrão)**, **claro** e **sistema**, com troca no rodapé da barra lateral e em **Conta › Aparência** (sem FOUC, preferência salva no navegador).
