import Fastify, { type FastifyError, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import jwt from "@fastify/jwt";
import rateLimit from "@fastify/rate-limit";
import helmet from "@fastify/helmet";
import { ZodError } from "zod";
import { assertProductionSecrets, env } from "./env.js";
import { prisma } from "./db.js";
import { AUTH_COOKIE, CSRF_COOKIE } from "./constants.js";
import { authRoutes } from "./routes/auth.js";
import { dataRoutes } from "./routes/data.js";

assertProductionSecrets();

const app = Fastify({
  logger: {
    level: env.isProd ? "info" : "debug",
    // Nunca logar cookies/authorization.
    redact: ["req.headers.authorization", "req.headers.cookie"],
  },
  forceCloseConnections: true,
  // O runtime do Fastify aceita número de hops, mas o tipo publicado só
  // declara boolean | string | string[].
  trustProxy: env.trustProxy as boolean | string | string[],
  bodyLimit: 1024 * 1024, // 1 MB (a rota de import sobe o limite)
  connectionTimeout: 15_000,
  keepAliveTimeout: 65_000,
  requestTimeout: 20_000,
});

await app.register(helmet, {
  contentSecurityPolicy: false, // a API só devolve JSON
  crossOriginResourcePolicy: { policy: "same-site" },
});

await app.register(cors, {
  origin: env.corsOrigins,
  credentials: true,
  allowedHeaders: ["Content-Type", "Authorization", "x-csrf-token"],
  methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
  maxAge: 600,
});

await app.register(cookie);
await app.register(jwt, {
  secret: env.jwtSecret,
  sign: { algorithm: "HS256" },
  verify: { algorithms: ["HS256"] },
});
await app.register(rateLimit, {
  global: true,
  max: 300,
  timeWindow: "1 minute",
});

app.setErrorHandler((error: FastifyError, request, reply) => {
  if (error instanceof ZodError) {
    return reply.code(400).send({ error: "invalid", issues: error.issues });
  }
  const status = error.statusCode ?? 500;
  if (status >= 500) {
    request.log.error({ err: error }, "unhandled error");
    return reply
      .code(status)
      .send({ error: env.isProd ? "server_error" : error.message });
  }
  return reply.code(status).send({ error: error.message });
});

interface SessionPayload {
  sub: string;
  tv: number;
}

function readToken(request: FastifyRequest): SessionPayload | null {
  const authHeader = request.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    try {
      return app.jwt.verify(authHeader.slice(7)) as SessionPayload;
    } catch {
      /* cai para o cookie */
    }
  }
  const cookieToken = request.cookies?.[AUTH_COOKIE];
  if (cookieToken) {
    try {
      return app.jwt.verify(cookieToken) as SessionPayload;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Autentica a requisição, valida o CSRF em métodos que alteram estado e
 * confere o `tokenVersion` do usuário (revogação de sessão).
 */
app.decorate("authenticate", async function (request, reply) {
  const payload = readToken(request);
  if (!payload || typeof payload.sub !== "string") {
    return reply.code(401).send({ error: "unauthorized" });
  }

  // A sessão só vale enquanto o tokenVersion do banco bater: trocar a senha,
  // redefinir a senha ou "sair de todos os dispositivos" invalida na hora.
  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { tokenVersion: true },
  });
  if (!user || user.tokenVersion !== payload.tv) {
    return reply.code(401).send({ error: "unauthorized" });
  }
  request.user = payload;

  if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) {
    const header = request.headers["x-csrf-token"];
    const csrf = request.cookies?.[CSRF_COOKIE];
    if (!csrf || !header || header !== csrf) {
      return reply.code(403).send({ error: "csrf" });
    }
  }
});

// Respostas da API nunca devem ficar em cache (dados financeiros por usuário).
app.addHook("onSend", async (request, reply, payload) => {
  if (request.url.startsWith("/api/")) {
    reply.header("Cache-Control", "no-store");
  }
  return payload;
});

await app.register(authRoutes, { prefix: "/api/auth" });
await app.register(dataRoutes, { prefix: "/api" });

app.get("/health", () => ({ ok: true }));

const shutdown = async (signal: string) => {
  app.log.info(`received ${signal}, shutting down`);
  const timer = setTimeout(() => process.exit(1), 2000);
  timer.unref();
  try {
    await app.close();
  } catch {
    /* ignore */
  }
  try {
    await prisma.$disconnect();
  } catch {
    /* ignore */
  }
  process.exit(0);
};

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

try {
  await app.listen({ port: env.port, host: env.host });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
