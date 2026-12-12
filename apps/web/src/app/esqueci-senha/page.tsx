"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, Loader2, MailCheck } from "lucide-react";
import { emailSchema } from "@stash/shared";
import { useAuth } from "@/lib/auth";
import { Button, Field, Input } from "@/components/ui";
import { AuthCard, AuthMessage } from "@/components/AuthCard";

export default function ForgotPasswordPage() {
  const { forgotPassword } = useAuth();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [devLink, setDevLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const emailValid = emailSchema.safeParse(email).success;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!emailValid || loading) return;
    setError(null);
    setLoading(true);
    try {
      const result = await forgotPassword(email.trim());
      setDevLink(result.devLink ?? null);
      setSent(true);
    } catch {
      setError("Não foi possível enviar agora. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard
      title="Esqueci minha senha"
      subtitle="Enviaremos um link para você criar uma nova senha."
      footer={
        <Link href="/login" className="font-semibold text-brand">
          Voltar para o login
        </Link>
      }
    >
      {sent ? (
        <div className="flex flex-col gap-4">
          <AuthMessage kind="info">
            <span className="flex items-start gap-2">
              <MailCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Se existir uma conta com <strong>{email.trim()}</strong>,
                enviamos um link para redefinir a senha. O link vale por 30
                minutos.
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

          <Button variant="secondary" onClick={() => setSent(false)}>
            Enviar para outro e-mail
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field
            label="E-mail"
            hint={
              email.length > 0 && !emailValid ? "Formato inválido" : undefined
            }
          >
            <Input
              type="email"
              required
              autoFocus
              value={email}
              autoComplete="email"
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@email.com"
            />
          </Field>

          {error && (
            <AuthMessage kind="error">
              <span className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4" /> {error}
              </span>
            </AuthMessage>
          )}

          <Button type="submit" disabled={!emailValid || loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Enviar link
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
