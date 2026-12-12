import "dotenv/config";
import { parseAutoVerify } from "./flags.js";

const defaultOrigins = ["http://localhost:3000", "http://127.0.0.1:3000"];

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return value === "true" || value === "1";
}

/**
 * `trustProxy` aceita:
 *  - `false` (padrão): não confia em X-Forwarded-For;
 *  - um número de hops (ex.: `1` quando a API só é acessível via proxy do Next);
 *  - uma lista de IPs/CIDRs separados por vírgula.
 *
 * Nunca use `true`: isso confia em qualquer X-Forwarded-For recebido, o que
 * permite forjar o IP e burlar o rate limit.
 */
function parseTrustProxy(value: string | undefined): boolean | number | string[] {
  if (!value || value === "false" || value === "0") return false;
  if (/^\d+$/.test(value)) return Number(value);
  return value.split(",").map((entry) => entry.trim()).filter(Boolean);
}

const autoVerify = parseAutoVerify(process.env.AUTO_VERIFY_EMAILS);

/**
 * Exceção de teste: e-mails configurados em `AUTO_VERIFY_EMAILS` entram sem
 * confirmação. Use "*" para liberar todos. Em produção, prefira verificar um
 * domínio na Resend e manter esta variável vazia.
 */
export function autoVerifiesEmail(email: string): boolean {
  return autoVerify.all || autoVerify.emails.has(email.trim().toLowerCase());
}

const webUrl = (process.env.WEB_URL ?? "http://localhost:3000").replace(/\/+$/, "");

export const env = {
  databaseUrl: process.env.DATABASE_URL ?? "",
  jwtSecret: process.env.JWT_SECRET ?? "dev-stash-secret-change-me",
  port: Number(process.env.PORT ?? 3333),
  host: process.env.HOST ?? "0.0.0.0",
  webUrl,
  corsOrigins: process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(",").map((o) => o.trim()).filter(Boolean)
    : defaultOrigins,
  pwnedCheck: bool(process.env.PWNED_CHECK, true),
  captchaSecret: process.env.CAPTCHA_SECRET ?? "",
  encryptionKey: process.env.ENCRYPTION_KEY ?? "",
  encryptionKeyPrevious: process.env.ENCRYPTION_KEY_PREVIOUS ?? "",
  resendApiKey: process.env.RESEND_API_KEY ?? "",
  mailFrom: process.env.MAIL_FROM ?? "Stash <onboarding@resend.dev>",
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  isProd: process.env.NODE_ENV === "production",
  isDev: process.env.NODE_ENV === "development",
};

export const captchaEnabled = env.captchaSecret.length > 0;
export const mailEnabled = Boolean(env.resendApiKey);

export function assertProductionSecrets() {
  if (!env.isProd) return;

  const problems: string[] = [];

  const weakJwt =
    !env.jwtSecret ||
    env.jwtSecret.length < 32 ||
    env.jwtSecret.startsWith("dev-") ||
    env.jwtSecret.includes("troque");
  if (weakJwt) {
    problems.push(
      "JWT_SECRET fraco/ausente. Defina um segredo longo e aleatório (ex.: openssl rand -base64 48).",
    );
  }

  if (!env.encryptionKey || env.encryptionKey.length < 32) {
    problems.push(
      "ENCRYPTION_KEY ausente/curta. Sem ela os campos de texto seriam gravados em claro (ex.: openssl rand -base64 32).",
    );
  }

  if (env.corsOrigins.includes("*")) {
    problems.push(
      "CORS_ORIGIN=* não é permitido em produção. Liste as origens exatas.",
    );
  }

  if (!env.webUrl.startsWith("https://")) {
    problems.push(
      "WEB_URL deve usar https:// em produção (links de e-mail e cookies Secure).",
    );
  }

  if (!mailEnabled) {
    problems.push(
      "E-mail não configurado: defina RESEND_API_KEY — sem isso a verificação de e-mail e o reset de senha não funcionam.",
    );
  }

  if (env.trustProxy === false) {
    console.warn(
      "[stash] TRUST_PROXY desligado: se a API estiver atrás do proxy do Next, todos os clientes compartilham o mesmo IP para rate limit.",
    );
  }

  if (problems.length > 0) {
    throw new Error(`Configuração de produção inválida:\n- ${problems.join("\n- ")}`);
  }
}
