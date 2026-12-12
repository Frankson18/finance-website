-- Papel da aplicação no Neon (role usado pela API, sem bypass de RLS).
-- Rode no SQL Editor do Neon (branch `production`) DEPOIS de aplicar as migrations.
--
-- IMPORTANTE:
--  - A senha vai entre ASPAS SIMPLES RETAS: PASSWORD 'minha-senha'
--  - NÃO use aspas duplas ("...") nem aspas curvas (“...”) — isso gera erro de sintaxe.
--  - Se a senha tiver aspas simples, dobre: PASSWORD 'minha''senha'
--  - Troque TROQUE-ESTA-SENHA por uma senha forte.
--  - Ajuste o banco se não for `neondb`.
--  - Se o papel já existir, pule o CREATE ROLE e rode só os GRANT.
--
-- Depois use este usuário na DATABASE_URL (pooled):
-- postgresql://stash_app:<SENHA>@<host-pooler>/neondb?sslmode=require&pgbouncer=true
CREATE ROLE stash_app LOGIN PASSWORD 'TROQUE-ESTA-SENHA';

GRANT CONNECT ON DATABASE neondb TO stash_app;
GRANT USAGE ON SCHEMA public TO stash_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO stash_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO stash_app;
