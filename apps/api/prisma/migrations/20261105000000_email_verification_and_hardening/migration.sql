-- Endurecimento de autenticação + verificação de e-mail + exclusão de conta.
-- Também: dinheiro em NUMERIC(14,2), FKs de cardId/goalId e RLS em Settings.

-- ---------------------------------------------------------------------------
-- 1) Limpeza antes de criar as FKs: referências órfãs ou de outro usuário
--    (aplicação antiga permitia cardId/goalId arbitrários).
-- ---------------------------------------------------------------------------
UPDATE "Transaction" AS t
SET "cardId" = NULL
WHERE t."cardId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "Card" c WHERE c."id" = t."cardId" AND c."userId" = t."userId"
  );

UPDATE "Transaction" AS t
SET "goalId" = NULL
WHERE t."goalId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "Goal" g WHERE g."id" = t."goalId" AND g."userId" = t."userId"
  );

-- ---------------------------------------------------------------------------
-- 2) OAuth com Google foi removido.
-- ---------------------------------------------------------------------------
DROP INDEX "User_googleId_key";

-- ---------------------------------------------------------------------------
-- 3) Dinheiro em DECIMAL(14,2) (antes era DOUBLE PRECISION).
-- ---------------------------------------------------------------------------
ALTER TABLE "Card" ALTER COLUMN "limit_amount" SET DATA TYPE DECIMAL(14,2);
ALTER TABLE "Goal" ALTER COLUMN "target" SET DATA TYPE DECIMAL(14,2);
ALTER TABLE "Settings" ALTER COLUMN "openingBalance" SET DATA TYPE DECIMAL(14,2);
ALTER TABLE "Transaction" ALTER COLUMN "amount" SET DATA TYPE DECIMAL(14,2);

-- ---------------------------------------------------------------------------
-- 4) Novos campos de conta e tokens de e-mail.
-- ---------------------------------------------------------------------------
ALTER TABLE "User"
  DROP COLUMN "googleId",
  ADD COLUMN "emailVerified" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "emailVerifiedAt" TIMESTAMP(3),
  ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;

-- Contas que já existiam foram criadas antes da verificação de e-mail:
-- não faz sentido bloqueá-las agora.
UPDATE "User"
SET "emailVerified" = true, "emailVerifiedAt" = CURRENT_TIMESTAMP
WHERE "emailVerified" = false;

CREATE TABLE "AuthToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AuthToken_tokenHash_key" ON "AuthToken"("tokenHash");
CREATE INDEX "AuthToken_userId_type_idx" ON "AuthToken"("userId", "type");
CREATE INDEX "AuthToken_expiresAt_idx" ON "AuthToken"("expiresAt");

CREATE INDEX "Transaction_userId_createdAt_idx" ON "Transaction"("userId", "createdAt");
CREATE INDEX "Transaction_cardId_idx" ON "Transaction"("cardId");
CREATE INDEX "Transaction_goalId_idx" ON "Transaction"("goalId");

ALTER TABLE "AuthToken" ADD CONSTRAINT "AuthToken_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_cardId_fkey"
  FOREIGN KEY ("cardId") REFERENCES "Card"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_goalId_fkey"
  FOREIGN KEY ("goalId") REFERENCES "Goal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- 5) RLS também em Settings (guardava openingBalance fora da política).
--    A API define app.user_id em toda transação via runAsUser().
-- ---------------------------------------------------------------------------
ALTER TABLE "Settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Settings" FORCE ROW LEVEL SECURITY;

CREATE POLICY "settings_user_isolation" ON "Settings"
  USING ("userId" = current_setting('app.user_id', true))
  WITH CHECK ("userId" = current_setting('app.user_id', true));
