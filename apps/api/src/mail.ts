import { env, mailEnabled } from "./env.js";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

async function sendWithResend(mail: Mail): Promise<void> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.mailFrom,
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Resend ${res.status}: ${detail.slice(0, 300)}`);
  }
}

/**
 * Envia um e-mail via API HTTP da Resend (`RESEND_API_KEY`).
 * Funciona em qualquer host, inclusive Render free (que bloqueia SMTP).
 * Sem a chave: em dev imprime no console; em produção lança erro.
 */
export async function sendMail(mail: Mail): Promise<void> {
  if (!mailEnabled) {
    if (env.isProd) throw new Error("E-mail não configurado (RESEND_API_KEY)");
    console.info(
      `\n[mail:dev] Para: ${mail.to}\n[mail:dev] Assunto: ${mail.subject}\n${mail.text}\n`,
    );
    return;
  }
  await sendWithResend(mail);
}

function layout(title: string, body: string, footer: string): string {
  return `<!doctype html>
<html lang="pt-BR">
  <body style="margin:0;padding:24px;background:#f4f5f7;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#1d1f23">
    <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:12px;padding:28px;border:1px solid #e3e5e8">
      <p style="margin:0 0 20px;font-size:18px;font-weight:800;letter-spacing:-0.02em">Stash</p>
      <h1 style="margin:0 0 12px;font-size:20px">${escapeHtml(title)}</h1>
      ${body}
      <p style="margin:24px 0 0;font-size:12px;color:#6b7280">${escapeHtml(footer)}</p>
    </div>
  </body>
</html>`;
}

function button(href: string, label: string): string {
  return `<p style="margin:24px 0"><a href="${escapeHtml(href)}" style="display:inline-block;background:#1d4ed8;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px">${escapeHtml(label)}</a></p>
  <p style="margin:0;font-size:12px;color:#6b7280;word-break:break-all">Se o botão não funcionar, copie este link:<br />${escapeHtml(href)}</p>`;
}

export function verificationMail(to: string, name: string | null, link: string): Mail {
  const greeting = name ? `Olá, ${name}!` : "Olá!";
  return {
    to,
    subject: "Confirme seu e-mail no Stash",
    text: `${greeting}\n\nConfirme seu e-mail para ativar sua conta no Stash:\n${link}\n\nO link expira em 24 horas. Se você não criou a conta, ignore este e-mail.`,
    html: layout(
      "Confirme seu e-mail",
      `<p style="margin:0;font-size:14px;line-height:1.6">${escapeHtml(greeting)} Confirme seu e-mail para ativar sua conta no Stash.</p>${button(link, "Confirmar e-mail")}`,
      "O link expira em 24 horas. Se você não criou a conta, ignore este e-mail.",
    ),
  };
}

export function passwordResetMail(to: string, name: string | null, link: string): Mail {
  const greeting = name ? `Olá, ${name}!` : "Olá!";
  return {
    to,
    subject: "Redefinir sua senha no Stash",
    text: `${greeting}\n\nRecebemos um pedido para redefinir sua senha:\n${link}\n\nO link expira em 30 minutos e só pode ser usado uma vez. Se não foi você, ignore este e-mail — sua senha continua a mesma.`,
    html: layout(
      "Redefinir senha",
      `<p style="margin:0;font-size:14px;line-height:1.6">${escapeHtml(greeting)} Recebemos um pedido para redefinir sua senha.</p>${button(link, "Criar nova senha")}`,
      "O link expira em 30 minutos e só pode ser usado uma vez. Se não foi você, ignore este e-mail.",
    ),
  };
}

export function accountLockedMail(to: string, name: string | null, minutes: number): Mail {
  const greeting = name ? `Olá, ${name}!` : "Olá!";
  return {
    to,
    subject: "Bloqueio temporário de acesso no Stash",
    text: `${greeting}\n\nDetectamos muitas tentativas de login sem sucesso na sua conta. Por segurança, o acesso por senha fica bloqueado por ${minutes} minutos.\n\nSe não foi você, redefina sua senha: ${env.webUrl}/esqueci-senha`,
    html: layout(
      "Acesso bloqueado temporariamente",
      `<p style="margin:0;font-size:14px;line-height:1.6">${escapeHtml(greeting)} Detectamos muitas tentativas de login sem sucesso na sua conta. Por segurança, o acesso por senha fica bloqueado por <strong>${minutes} minutos</strong>.</p><p style="margin:16px 0 0;font-size:14px">Se não foi você, <a href="${escapeHtml(`${env.webUrl}/esqueci-senha`)}">redefina sua senha</a>.</p>`,
      "Você recebeu este e-mail porque alguém tentou entrar na sua conta.",
    ),
  };
}
