"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Check, Loader2, MailCheck } from "lucide-react";
import { emailSchema } from "@fluxo/shared";
import { useAuth } from "@/lib/auth";
import { ApiError } from "@/lib/api";
import { Button, Field, Input, cx } from "@/components/ui";
import { PasswordInput } from "@/components/PasswordInput";
import { Captcha } from "@/components/Captcha";
import { AuthCard, AuthMessage } from "@/components/AuthCard";

export default function LoginPage() {
  const { login, user, ready, providers, resendVerification } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [created, setCreated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent">(
    "idle",
  );
  const [loading, setLoading] = useState(false);

  const emailValid = emailSchema.safeParse(email).success;
  const canSubmit = emailValid && password.length > 0 && !loading;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("created") === "1") setCreated(true);
  }, []);

  useEffect(() => {
    if (ready && user) router.replace("/saldos");
  }, [ready, user, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setError(null);
    setNeedsVerification(false);
    setLoading(true);
    try {
      await login(email.trim(), password, captchaToken || undefined);
      router.replace("/saldos");
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "";
      if (code === "email_not_verified") {
        setNeedsVerification(true);
      } else if (code === "invalid_credentials") {
        setError("E-mail ou senha inválidos.");
      } else if (code === "locked") {
        setError(
          "Muitas tentativas. Aguarde alguns minutos ou redefina sua senha.",
        );
      } else if (code === "captcha") {
        setError("Confirme o captcha para continuar.");
      } else {
        setError("Não foi possível entrar. Tente novamente.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function resend() {
    if (!emailValid) return;
    setResendState("sending");
    try {
      await resendVerification(email.trim());
    } finally {
      setResendState("sent");
    }
  }

  return (
    <AuthCard
      title="Entrar"
      subtitle="Acesse sua conta para sincronizar suas finanças."
      footer={
        <>
          Não tem conta?{" "}
          <Link href="/cadastro" className="font-semibold text-brand">
            Criar conta
          </Link>
        </>
      }
    >
      {created && (
        <div className="mb-4">
          <AuthMessage kind="success">
            <span className="flex items-center gap-2">
              <Check className="h-4 w-4" /> Conta criada! Confirme seu e-mail
              antes de entrar.
            </span>
          </AuthMessage>
        </div>
      )}

      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field
          label="E-mail"
          hint={email.length > 0 && !emailValid ? "Formato inválido" : undefined}
        >
          <Input
            type="email"
            required
            autoFocus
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
            autoComplete="current-password"
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
        </Field>

        {providers.captcha && <Captcha onToken={setCaptchaToken} />}

        {needsVerification && (
          <AuthMessage kind="info">
            <span className="flex flex-col gap-2">
              <span className="flex items-center gap-2">
                <MailCheck className="h-4 w-4" />
                Confirme seu e-mail para entrar. Não recebeu?
              </span>
              {resendState === "sent" ? (
                <span className="text-brand">
                  Se a conta existir, enviamos um novo link.
                </span>
              ) : (
                <button
                  type="button"
                  onClick={resend}
                  disabled={resendState === "sending" || !emailValid}
                  className="w-fit font-semibold text-brand underline-offset-2 hover:underline disabled:opacity-50"
                >
                  {resendState === "sending" ? "Enviando…" : "Reenviar link"}
                </button>
              )}
            </span>
          </AuthMessage>
        )}

        {error && (
          <AuthMessage kind="error">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4" /> {error}
            </span>
          </AuthMessage>
        )}

        <Button type="submit" disabled={!canSubmit}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Entrar
        </Button>
      </form>

      <p className="mt-4 text-center text-xs">
        <Link href="/esqueci-senha" className="font-semibold text-brand">
          Esqueci minha senha
        </Link>
      </p>
    </AuthCard>
  );
}
