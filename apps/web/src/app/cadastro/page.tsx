"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Check, Loader2, MailCheck, X } from "lucide-react";
import { emailSchema, passwordIsValid, PASSWORD_RULES } from "@stash/shared";
import { useAuth } from "@/lib/auth";
import { ApiError } from "@/lib/api";
import { Button, Field, Input, cx } from "@/components/ui";
import { PasswordInput } from "@/components/PasswordInput";
import { Captcha } from "@/components/Captcha";
import { AuthCard, AuthMessage } from "@/components/AuthCard";

export default function RegisterPage() {
  const { register, user, ready, providers, resendVerification } = useAuth();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [verifiedNow, setVerifiedNow] = useState(false);
  const [devLink, setDevLink] = useState<string | null>(null);
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent">(
    "idle",
  );

  const emailValid = emailSchema.safeParse(email).success;
  const passwordValid = passwordIsValid(password);
  const nameValid = name.trim().length === 0 || name.trim().length >= 2;
  const confirmValid = confirm.length > 0 && confirm === password;
  const canSubmit =
    emailValid && passwordValid && confirmValid && nameValid && !loading;

  const rules = PASSWORD_RULES.map((r) => ({ ...r, ok: r.test(password) }));

  useEffect(() => {
    if (ready && user) router.replace("/saldos");
  }, [ready, user, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setError(null);
    setLoading(true);
    try {
      const result = await register(
        email.trim(),
        password,
        name.trim() || undefined,
        captchaToken || undefined,
      );
      if (result.verified) {
        setVerifiedNow(true);
        return;
      }
      setDevLink(result.devLink ?? null);
      setSentTo(email.trim());
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "";
      setError(
        code === "pwned_password"
          ? "Essa senha apareceu em vazamentos de dados. Escolha outra."
          : code === "captcha"
            ? "Confirme o captcha para continuar."
            : code === "invalid"
              ? "Verifique os dados informados."
              : "Não foi possível criar a conta. Tente novamente.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function resend() {
    if (!sentTo) return;
    setResendState("sending");
    try {
      const result = await resendVerification(sentTo);
      if (result.devLink) setDevLink(result.devLink);
    } finally {
      setResendState("sent");
    }
  }

  if (verifiedNow) {
    return (
      <AuthCard
        title="Conta criada"
        subtitle="Sua conta já está ativa."
        footer={
          <Link href="/login" className="font-semibold text-brand">
            Ir para o login
          </Link>
        }
      >
        <AuthMessage kind="success">
          <span className="flex items-center gap-2">
            <Check className="h-4 w-4" /> Você já pode entrar com seu e-mail e
            senha.
          </span>
        </AuthMessage>
      </AuthCard>
    );
  }

  if (sentTo) {
    return (
      <AuthCard
        title="Confirme seu e-mail"
        subtitle={`Enviamos um link de confirmação para ${sentTo}.`}
        footer={
          <Link href="/login" className="font-semibold text-brand">
            Ir para o login
          </Link>
        }
      >
        <div className="flex flex-col gap-4">
          <AuthMessage kind="info">
            <span className="flex items-start gap-2">
              <MailCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Abra o e-mail e clique no link para ativar a conta. O link vale
                por 24 horas. Não esqueça de conferir a caixa de spam.
              </span>
            </span>
          </AuthMessage>

          {devLink && (
            <AuthMessage kind="info">
              <span className="flex flex-col gap-1">
                <span className="font-semibold">
                  Modo desenvolvimento (sem SMTP):
                </span>
                <a
                  href={devLink}
                  className="break-all text-brand underline-offset-2 hover:underline"
                >
                  {devLink}
                </a>
              </span>
            </AuthMessage>
          )}

          {resendState === "sent" ? (
            <AuthMessage kind="success">
              Se a conta ainda não estiver confirmada, enviamos um novo link.
            </AuthMessage>
          ) : (
            <Button
              variant="secondary"
              onClick={resend}
              disabled={resendState === "sending"}
            >
              {resendState === "sending" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : null}
              Reenviar e-mail
            </Button>
          )}
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Criar conta"
      subtitle="Comece a organizar suas finanças em poucos segundos."
      footer={
        <>
          Já tem conta?{" "}
          <Link href="/login" className="font-semibold text-brand">
            Entrar
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Nome" hint="Opcional">
          <Input
            value={name}
            autoComplete="name"
            onChange={(e) => setName(e.target.value)}
            placeholder="Como podemos te chamar?"
            className={cx(!nameValid && "border-red/60")}
          />
        </Field>

        <Field
          label="E-mail"
          hint={
            email.length > 0 && !emailValid ? "Formato inválido" : undefined
          }
        >
          <Input
            type="email"
            required
            value={email}
            autoComplete="email"
            onChange={(e) => setEmail(e.target.value)}
            placeholder="voce@email.com"
            className={cx(email.length > 0 && !emailValid && "border-red/60")}
          />
        </Field>

        <Field label="Senha">
          <PasswordInput
            required
            value={password}
            autoComplete="new-password"
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
        </Field>

        <ul className="flex flex-col gap-1">
          {rules.map((r) => (
            <li
              key={r.key}
              className={cx(
                "flex items-center gap-1.5 text-xs",
                r.ok ? "text-[#4fa03f]" : "text-muted",
              )}
            >
              {r.ok ? (
                <Check className="h-3 w-3" />
              ) : (
                <X className="h-3 w-3" />
              )}
              {r.label}
            </li>
          ))}
        </ul>

        <Field
          label="Repetir senha"
          hint={
            confirm.length > 0 && confirm !== password
              ? "As senhas não conferem"
              : undefined
          }
        >
          <PasswordInput
            required
            value={confirm}
            autoComplete="new-password"
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="••••••••"
          />
        </Field>

        {providers.captcha && <Captcha onToken={setCaptchaToken} />}

        {error && (
          <AuthMessage kind="error">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4" /> {error}
            </span>
          </AuthMessage>
        )}

        <Button type="submit" disabled={!canSubmit}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Criar conta
        </Button>

        <p className="text-center text-[11px] text-muted">
          Ao criar a conta você concorda com o uso dos seus dados apenas para
          operar o Stash. Você pode excluir a conta quando quiser.
        </p>
      </form>
    </AuthCard>
  );
}
