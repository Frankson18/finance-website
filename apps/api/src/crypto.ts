import crypto from "node:crypto";
import { env } from "./env.js";

/**
 * Criptografia de campos de texto em repouso (AES-256-GCM).
 *
 * Formato atual (v2): `enc:v2:<keyId>:<base64(iv|tag|ciphertext)>`
 *  - `keyId` permite detectar troca de chave e apoiar rotação
 *    (`ENCRYPTION_KEY_PREVIOUS` descriptografa o que ficou na chave antiga);
 *  - `aad` (dados associados) amarra o ciphertext ao usuário/campo, impedindo
 *    que alguém com escrita no banco troque um valor por outro.
 *
 * Formato legado (v1): `enc:v1:<base64(iv|tag|ciphertext)>`, sem AAD.
 */
const PREFIX = "enc:v2:";
const LEGACY_PREFIX = "enc:v1:";

function derive(raw: string): Buffer {
  return crypto.createHash("sha256").update(raw).digest();
}

function keyId(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 12);
}

const currentKey = env.encryptionKey ? derive(env.encryptionKey) : null;
const currentKeyId = env.encryptionKey ? keyId(env.encryptionKey) : null;
const previousKey = env.encryptionKeyPrevious
  ? derive(env.encryptionKeyPrevious)
  : null;
const previousKeyId = env.encryptionKeyPrevious
  ? keyId(env.encryptionKeyPrevious)
  : null;

const warned = new Set<string>();
function warnOnce(key: string, message: string) {
  if (warned.has(key)) return;
  warned.add(key);
  console.error(`[crypto] ${message}`);
}

export function encryptionEnabled(): boolean {
  return currentKey !== null;
}

export function encryptField(plain: string, aad?: string): string {
  if (!currentKey || !currentKeyId) {
    // Em produção o boot já falha sem chave; em dev gravamos em claro.
    warnOnce(
      "no-key",
      "ENCRYPTION_KEY não configurada — os campos de texto estão sendo gravados em claro.",
    );
    return plain;
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", currentKey, iv);
  if (aad) cipher.setAAD(Buffer.from(aad, "utf8"));
  const encrypted = Buffer.concat([
    cipher.update(plain, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return (
    PREFIX +
    currentKeyId +
    ":" +
    Buffer.concat([iv, tag, encrypted]).toString("base64")
  );
}

export function decryptField(
  value: string | null | undefined,
  aad?: string,
): string {
  if (!value) return "";

  if (value.startsWith(PREFIX)) {
    const rest = value.slice(PREFIX.length);
    const separator = rest.indexOf(":");
    if (separator < 0) {
      warnOnce("malformed", "Valor criptografado malformado encontrado.");
      return "";
    }
    const id = rest.slice(0, separator);
    const key =
      id === currentKeyId ? currentKey : id === previousKeyId ? previousKey : null;
    if (!key) {
      warnOnce(
        `missing-key:${id}`,
        `Ciphertext com keyId ${id} não corresponde à chave atual. Defina ENCRYPTION_KEY_PREVIOUS se a chave foi rotacionada.`,
      );
      return "";
    }
    try {
      const raw = Buffer.from(rest.slice(separator + 1), "base64");
      const iv = raw.subarray(0, 12);
      const tag = raw.subarray(12, 28);
      const data = raw.subarray(28);
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
      if (aad) decipher.setAAD(Buffer.from(aad, "utf8"));
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(data), decipher.final()]).toString(
        "utf8",
      );
    } catch {
      warnOnce(
        "bad-tag",
        "Falha ao descriptografar um campo (chave errada ou dado corrompido).",
      );
      return "";
    }
  }

  if (value.startsWith(LEGACY_PREFIX)) {
    if (!currentKey) return "";
    try {
      const raw = Buffer.from(value.slice(LEGACY_PREFIX.length), "base64");
      const iv = raw.subarray(0, 12);
      const tag = raw.subarray(12, 28);
      const data = raw.subarray(28);
      const decipher = crypto.createDecipheriv("aes-256-gcm", currentKey, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(data), decipher.final()]).toString(
        "utf8",
      );
    } catch {
      warnOnce("legacy", "Falha ao descriptografar um valor no formato antigo.");
      return "";
    }
  }

  // Texto puro legado (gravado antes da criptografia existir).
  return value;
}
