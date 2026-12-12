"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Check, Loader2 } from "lucide-react";
import { passwordIsValid, PASSWORD_RULES } from "@stash/shared";
import { useAuth } from "@/lib/auth";
import { ApiError } from "@/lib/api";
import { Button, Field, cx } from "@/components/ui";
import { PasswordInput } from "@/components/PasswordInput";
import { AuthCard, AuthMessage } from "@/components/AuthCard";

export default function ResetPasswordPage() {
  const { resetPassword } = useAuth();
  const [token, setToken] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setToken(params.get("token"));
    setChecked(true);
  }, []);

  const valid =
    passwordIsValid(password) && confirm.length > 0 && confirm === password;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || !token || loading) return;
    setError(null);
    setLoading(true);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "";
      setError(
        code === "invalid_token"
          ? "Este link expirou ou já foi usado. Peça um novo."
          : code === "pwned_password"
            ? "Essa senha apareceu em vazamentos. Escolha outra."
            : "Não foi possível redefinir. Tente novamente.",
      );
    } finally {
      setLoading(false);
    }
  }

  if (!checked) {
    return (
      <AuthCard title="Nova senha" subtitle="Validando o link…">
        <Loader2 className="h-5 w-5 animate-spin text-brand" />
      </AuthCard>
    );
  }

  if (!token) {
    return (
      <AuthCard
        title="Link inválido"
        subtitle="O endereço não contém um token de redefinição."
        footer={
          <Link href="/esqueci-senha" className="font-semibold text-brand">
            Pedir novo link
          </Link>
        }
      >
        <AuthMessage kind="error">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4" /> Peça um novo link de
            redefinição.
          </span>
        </AuthMessage>
      </AuthCard>
    );
  }

  if (done) {
    return (
      <AuthCard
        title="Senha alterada"
        subtitle="Sua senha foi redefinida e as outras sessões foram encerradas."
        footer={
          <Link href="/login" className="font-semibold text-brand">
            Entrar com a nova senha
          </Link>
        }
      >
        <AuthMessage kind="success">
          <span className="flex items-center gap-2">
            <Check className="h-4 w-4" /> Tudo pronto.
          </span>
        </AuthMessage>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Nova senha"
      subtitle="Escolha uma senha forte que você ainda não usou."
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Nova senha">
          <PasswordInput
            required
            autoFocus
            value={password}
            autoComplete="new-password"
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
        </Field>

        <ul className="flex flex-col gap-1">
          {PASSWORD_RULES.map((r) => (
            <li
              key={r.key}
              className={cx(
                "flex items-center gap-1.5 text-xs",
                r.test(password) ? "text-[#4fa03f]" : "text-muted",
              )}
            >
              <Check className="h-3 w-3" /> {r.label}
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

        {error && (
          <AuthMessage kind="error">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4" /> {error}
            </span>
          </AuthMessage>
        )}

        <Button type="submit" disabled={!valid || loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Salvar nova senha
        </Button>
      </form>
    </AuthCard>
  );
}
