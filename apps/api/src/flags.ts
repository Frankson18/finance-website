/**
 * Interpreta a lista de e-mails que não exigem confirmação por e-mail
 * (`AUTO_VERIFY_EMAILS`). Aceita vírgulas e `*` para liberar todos.
 * Fica separado do `env.ts` para poder ser testado sem carregar o `.env`.
 */
export function parseAutoVerify(raw: string | undefined): {
  all: boolean;
  emails: Set<string>;
} {
  const entries = (raw ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  return {
    all: entries.includes("*"),
    emails: new Set(entries.filter((value) => value !== "*")),
  };
}
