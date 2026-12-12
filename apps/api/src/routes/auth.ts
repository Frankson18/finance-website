import type { FastifyInstance, FastifyReply } from "fastify";
import crypto from "node:crypto";
import {
  deleteAccountSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  setPasswordSchema,
  verifyEmailSchema,
} from "@stash/shared";
import { prisma } from "../db.js";
import { autoVerifiesEmail, captchaEnabled, env, mailEnabled } from "../env.js";
import { hashPassword, needsRehash, verifyPassword } from "../password.js";
import { AUTH_COOKIE, CSRF_COOKIE, SESSION_DAYS } from "../constants.js";
import { consumeToken, issueToken, TOKEN_TYPE } from "../tokens.js";
import {
  accountLockedMail,
  passwordResetMail,
  sendMail,
  verificationMail,
  type Mail,
} from "../mail.js";
import { runAsUser } from "../rls.js";

const MAX_FAILED = 10;
const LOCK_MINUTES = 15;

interface UserRow {
  id: string;
  email: string;
  name: string | null;
  passwordHash: string | null;
  emailVerified: boolean;
  tokenVersion: number;
  failedLoginCount: number;
  lockedUntil: Date | null;
}

function publicUser(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    hasPassword: Boolean(user.passwordHash),
    emailVerified: user.emailVerified,
  };
}

function setSession(reply: FastifyReply, token: string) {
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  reply.setCookie(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.isProd,
    path: "/",
    maxAge,
  });
  reply.setCookie(CSRF_COOKIE, crypto.randomBytes(24).toString("hex"), {
    httpOnly: false,
    sameSite: "lax",
    secure: env.isProd,
    path: "/",
    maxAge,
  });
}

function clearSession(reply: FastifyReply) {
  reply.clearCookie(AUTH_COOKIE, { path: "/" });
  reply.clearCookie(CSRF_COOKIE, { path: "/" });
}

async function verifyCaptcha(token?: string, ip?: string): Promise<boolean> {
  if (!captchaEnabled) return true;
  if (!token) return false;
  try {
    const body = new URLSearchParams({
      secret: env.captchaSecret,
      response: token,
    });
    if (ip) body.set("remoteip", ip);
    const res = await fetch("https://hcaptcha.com/siteverify", {
      method: "POST",
      body,
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return Boolean(data.success);
  } catch {
    return false;
  }
}

async function isPwned(password: string): Promise<boolean> {
  if (!env.pwnedCheck) return false;
  try {
    const sha1 = crypto
      .createHash("sha1")
      .update(password)
      .digest("hex")
      .toUpperCase();
    const prefix = sha1.slice(0, 5);
    const suffix = sha1.slice(5);
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { "Add-Padding": "true" },
    });
    if (!res.ok) return false;
    const text = await res.text();
    return text
      .split("\n")
      .some((line) => line.split(":")[0]?.trim() === suffix);
  } catch {
    return false;
  }
}

function webLink(path: string, token: string): string {
  return `${env.webUrl}${path}?token=${encodeURIComponent(token)}`;
}

/**
 * Em desenvolvimento sem e-mail configurado (RESEND_API_KEY), devolve o link na
 * resposta para que o fluxo possa ser testado. Nunca em produção.
 */
function devLink(link: string): { devLink?: string } {
  return env.isDev && !mailEnabled ? { devLink: link } : {};
}

export async function authRoutes(app: FastifyInstance) {
  // Hash usado quando o e-mail não existe: mantém o tempo de resposta parecido
  // com o de um usuário real (evita enumeração por timing).
  const dummyHash = await hashPassword("stash-dummy-password");

  function signSession(user: { id: string; tokenVersion: number }) {
    return app.jwt.sign(
      { sub: user.id, tv: user.tokenVersion },
      { expiresIn: `${SESSION_DAYS}d` },
    );
  }

  function sendInBackground(mail: Mail, log: FastifyInstance["log"]) {
    void sendMail(mail).catch((err) => {
      log.error({ err }, "falha ao enviar e-mail");
    });
  }

  async function registerFailure(
    user: Pick<UserRow, "id" | "email" | "name" | "failedLoginCount" | "lockedUntil">,
    log: FastifyInstance["log"],
  ) {
    // Já bloqueado: não reinicia a contagem (senão um erro zeraria o bloqueio).
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) return;

    const count = user.failedLoginCount + 1;
    const lock =
      count >= MAX_FAILED
        ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000)
        : null;

    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: lock ? 0 : count,
        lockedUntil: lock,
      },
    });

    if (lock) {
      sendInBackground(
        accountLockedMail(user.email, user.name, LOCK_MINUTES),
        log,
      );
    }
  }

  app.get("/providers", async () => ({
    captcha: captchaEnabled,
    mail: mailEnabled,
  }));

  app.post(
    "/register",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const parsed = registerSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: "invalid", issues: parsed.error.issues });
      }
      const { email, password, name } = parsed.data;
      const captchaToken = (request.body as { captchaToken?: string })
        ?.captchaToken;
      if (!(await verifyCaptcha(captchaToken, request.ip))) {
        return reply.code(400).send({ error: "captcha" });
      }
      if (await isPwned(password)) {
        return reply.code(400).send({ error: "pwned_password" });
      }

      // O hash acontece ANTES de saber se o e-mail existe: assim o tempo de
      // resposta é o mesmo nos dois casos (sem enumeração de contas).
      const passwordHash = await hashPassword(password);

      const existing = await prisma.user.findUnique({
        where: { email },
        select: { id: true },
      });
      if (existing) {
        // Resposta genérica: não revela se o e-mail já tem conta.
        return reply.code(202).send({ ok: true });
      }

      const userId = crypto.randomUUID();
      const autoVerified = autoVerifiesEmail(email);
      try {
        await runAsUser(userId, (tx) =>
          tx.user.create({
            data: {
              id: userId,
              email,
              name: name ?? null,
              passwordHash,
              emailVerified: autoVerified,
              emailVerifiedAt: autoVerified ? new Date() : null,
              settings: {
                create: {
                  openingBalance: 0,
                  projectionMonths: 12,
                  horizonMonths: 12,
                },
              },
            },
          }),
        );
      } catch (err) {
        if ((err as { code?: string }).code !== "P2002") throw err;
        return reply.code(202).send({ ok: true });
      }

      if (autoVerified) {
        return reply.code(202).send({ ok: true, verified: true });
      }

      const raw = await issueToken(userId, TOKEN_TYPE.emailVerify);
      const link = webLink("/verificar-email", raw);
      sendInBackground(verificationMail(email, name ?? null, link), request.log);

      return reply.code(202).send({ ok: true, ...devLink(link) });
    },
  );

  app.post(
    "/login",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const parsed = loginSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid" });
      }
      const { email, password } = parsed.data;
      const captchaToken = (request.body as { captchaToken?: string })
        ?.captchaToken;
      if (!(await verifyCaptcha(captchaToken, request.ip))) {
        return reply.code(400).send({ error: "captcha" });
      }

      const user = await prisma.user.findUnique({ where: { email } });

      // Sempre verifica a senha (com hash descartável se o usuário não existe),
      // para que o tempo de resposta não revele se a conta existe.
      const ok = await verifyPassword(
        password,
        user?.passwordHash ?? dummyHash,
      );

      if (!user || !user.passwordHash || !ok) {
        if (user) await registerFailure(user, request.log);
        return reply.code(401).send({ error: "invalid_credentials" });
      }

      const now = Date.now();
      if (user.lockedUntil && user.lockedUntil.getTime() > now) {
        // Só chega aqui quem provou saber a senha — não é oráculo de existência.
        return reply.code(429).send({
          error: "locked",
          retryInSeconds: Math.ceil((user.lockedUntil.getTime() - now) / 1000),
        });
      }

      if (!user.emailVerified) {
        if (!autoVerifiesEmail(user.email)) {
          return reply.code(403).send({ error: "email_not_verified" });
        }
        await prisma.user.update({
          where: { id: user.id },
          data: { emailVerified: true, emailVerifiedAt: new Date() },
        });
      }

      const newHash = needsRehash(user.passwordHash)
        ? await hashPassword(password)
        : undefined;

      if (user.failedLoginCount || user.lockedUntil || newHash) {
        await prisma.user.update({
          where: { id: user.id },
          data: {
            failedLoginCount: 0,
            lockedUntil: null,
            ...(newHash ? { passwordHash: newHash } : {}),
          },
        });
      }

      setSession(reply, signSession(user));
      return reply.send({ user: publicUser(user) });
    },
  );

  app.get(
    "/me",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const user = await prisma.user.findUnique({
        where: { id: request.user.sub },
      });
      if (!user) return reply.code(404).send({ error: "not_found" });
      return reply.send({ user: publicUser(user) });
    },
  );

  app.post(
    "/logout",
    { preHandler: [app.authenticate] },
    async (_request, reply) => {
      clearSession(reply);
      return reply.send({ ok: true });
    },
  );

  /** Encerra a sessão em todos os dispositivos. */
  app.post(
    "/logout-all",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      await prisma.user.update({
        where: { id: request.user.sub },
        data: { tokenVersion: { increment: 1 } },
      });
      clearSession(reply);
      return reply.send({ ok: true });
    },
  );

  app.post(
    "/password",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const parsed = setPasswordSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: "invalid", issues: parsed.error.issues });
      }
      const { currentPassword, password } = parsed.data;
      const user = await prisma.user.findUnique({
        where: { id: request.user.sub },
      });
      if (!user) return reply.code(404).send({ error: "not_found" });

      if (user.passwordHash) {
        if (!currentPassword) {
          return reply.code(400).send({ error: "current_required" });
        }
        const ok = await verifyPassword(currentPassword, user.passwordHash);
        if (!ok) {
          return reply.code(401).send({ error: "invalid_credentials" });
        }
      }
      if (await isPwned(password)) {
        return reply.code(400).send({ error: "pwned_password" });
      }

      // Revoga as outras sessões, mas mantém esta (o usuário acabou de provar
      // que conhece a senha atual).
      const updated = await prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash: await hashPassword(password),
          tokenVersion: { increment: 1 },
        },
        select: { tokenVersion: true },
      });
      await prisma.authToken.deleteMany({
        where: { userId: user.id, type: TOKEN_TYPE.passwordReset, usedAt: null },
      });

      setSession(
        reply,
        signSession({ id: user.id, tokenVersion: updated.tokenVersion }),
      );
      return reply.send({ ok: true });
    },
  );

  app.post(
    "/verify-email",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const parsed = verifyEmailSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_token" });
      }
      const userId = await consumeToken(
        parsed.data.token,
        TOKEN_TYPE.emailVerify,
      );
      if (!userId) return reply.code(400).send({ error: "invalid_token" });

      await prisma.user.update({
        where: { id: userId },
        data: {
          emailVerified: true,
          emailVerifiedAt: new Date(),
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      return reply.send({ ok: true });
    },
  );

  app.post(
    "/resend-verification",
    { config: { rateLimit: { max: 3, timeWindow: "5 minutes" } } },
    async (request, reply) => {
      const parsed = resendVerificationSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(202).send({ ok: true });
      }
      const user = await prisma.user.findUnique({
        where: { email: parsed.data.email },
      });

      let link: string | null = null;
      if (user && !user.emailVerified) {
        if (autoVerifiesEmail(user.email)) {
          await prisma.user.update({
            where: { id: user.id },
            data: { emailVerified: true, emailVerifiedAt: new Date() },
          });
        } else {
          const raw = await issueToken(user.id, TOKEN_TYPE.emailVerify);
          link = webLink("/verificar-email", raw);
          sendInBackground(
            verificationMail(user.email, user.name, link),
            request.log,
          );
        }
      }
      // Resposta sempre igual, exista ou não a conta / já verificada.
      return reply
        .code(202)
        .send({ ok: true, ...(link ? devLink(link) : {}) });
    },
  );

  app.post(
    "/forgot-password",
    { config: { rateLimit: { max: 5, timeWindow: "10 minutes" } } },
    async (request, reply) => {
      const parsed = forgotPasswordSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(202).send({ ok: true });
      }
      const user = await prisma.user.findUnique({
        where: { email: parsed.data.email },
      });

      let link: string | null = null;
      if (user) {
        const raw = await issueToken(user.id, TOKEN_TYPE.passwordReset);
        link = webLink("/redefinir-senha", raw);
        sendInBackground(
          passwordResetMail(user.email, user.name, link),
          request.log,
        );
      }
      return reply
        .code(202)
        .send({ ok: true, ...(link ? devLink(link) : {}) });
    },
  );

  app.post(
    "/reset-password",
    { config: { rateLimit: { max: 10, timeWindow: "10 minutes" } } },
    async (request, reply) => {
      const parsed = resetPasswordSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: "invalid", issues: parsed.error.issues });
      }
      if (await isPwned(parsed.data.password)) {
        return reply.code(400).send({ error: "pwned_password" });
      }

      const userId = await consumeToken(
        parsed.data.token,
        TOKEN_TYPE.passwordReset,
      );
      if (!userId) return reply.code(400).send({ error: "invalid_token" });

      // Redefinir a senha prova o controle do e-mail: a conta também passa a
      // ser considerada verificada. Todas as sessões antigas caem.
      await prisma.user.update({
        where: { id: userId },
        data: {
          passwordHash: await hashPassword(parsed.data.password),
          tokenVersion: { increment: 1 },
          failedLoginCount: 0,
          lockedUntil: null,
          emailVerified: true,
          emailVerifiedAt: new Date(),
        },
      });
      await prisma.authToken.deleteMany({
        where: { userId, type: TOKEN_TYPE.passwordReset, usedAt: null },
      });

      clearSession(reply);
      return reply.send({ ok: true });
    },
  );

  app.delete(
    "/account",
    {
      preHandler: [app.authenticate],
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
    },
    async (request, reply) => {
      const parsed = deleteAccountSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: "invalid", issues: parsed.error.issues });
      }

      const user = await prisma.user.findUnique({
        where: { id: request.user.sub },
      });
      if (!user) return reply.code(404).send({ error: "not_found" });

      if (parsed.data.confirmEmail !== user.email) {
        return reply.code(400).send({ error: "email_mismatch" });
      }
      if (user.passwordHash) {
        if (!parsed.data.password) {
          return reply.code(400).send({ error: "password_required" });
        }
        const ok = await verifyPassword(
          parsed.data.password,
          user.passwordHash,
        );
        if (!ok) return reply.code(401).send({ error: "invalid_credentials" });
      }

      // RLS em Settings exige o contexto do usuário também na exclusão.
      await runAsUser(user.id, (tx) =>
        tx.user.delete({ where: { id: user.id } }),
      );
      clearSession(reply);
      return reply.send({ ok: true });
    },
  );
}
