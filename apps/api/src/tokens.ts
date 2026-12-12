import crypto from "node:crypto";
import { prisma } from "./db.js";

export const TOKEN_TYPE = {
  emailVerify: "email_verify",
  passwordReset: "password_reset",
} as const;

export type TokenType = (typeof TOKEN_TYPE)[keyof typeof TOKEN_TYPE];

const TTL_MS: Record<TokenType, number> = {
  email_verify: 24 * 60 * 60 * 1000, // 24h
  password_reset: 30 * 60 * 1000, // 30min
};

/** Guardamos apenas o hash: o valor em claro só existe no e-mail. */
export function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

/**
 * Emite um token de uso único. Invalida os tokens anteriores do mesmo tipo
 * (só existe um link válido por vez) e limpa os expirados.
 */
export async function issueToken(
  userId: string,
  type: TokenType,
): Promise<string> {
  const raw = crypto.randomBytes(32).toString("base64url");
  const now = new Date();
  await prisma.$transaction([
    prisma.authToken.deleteMany({ where: { userId, type, usedAt: null } }),
    prisma.authToken.deleteMany({ where: { expiresAt: { lt: now } } }),
    prisma.authToken.create({
      data: {
        userId,
        type,
        tokenHash: hashToken(raw),
        expiresAt: new Date(now.getTime() + TTL_MS[type]),
      },
    }),
  ]);
  return raw;
}

/**
 * Consome um token de forma atômica: só a primeira requisição consegue
 * marcá-lo como usado (proteção contra replay em paralelo).
 */
export async function consumeToken(
  raw: string,
  type: TokenType,
): Promise<string | null> {
  const tokenHash = hashToken(raw);
  return prisma.$transaction(async (tx) => {
    const token = await tx.authToken.findUnique({ where: { tokenHash } });
    if (!token) return null;
    if (token.type !== type) return null;
    if (token.usedAt) return null;
    if (token.expiresAt.getTime() <= Date.now()) return null;

    const claimed = await tx.authToken.updateMany({
      where: { id: token.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (claimed.count !== 1) return null;
    return token.userId;
  });
}
