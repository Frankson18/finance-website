"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, Check, Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { AuthCard, AuthMessage } from "@/components/AuthCard";
import { Button } from "@/components/ui";

type State = "loading" | "success" | "error" | "missing";

export default function VerifyEmailPage() {
  const { verifyEmail } = useAuth();
  const [state, setState] = useState<State>("loading");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const token = new URLSearchParams(window.location.search).get("token");
    if (!token) {
      setState("missing");
      return;
    }
    verifyEmail(token)
      .then(() => setState("success"))
      .catch(() => setState("error"));
  }, [verifyEmail]);

  if (state === "loading") {
    return (
      <AuthCard title="Confirmando e-mail" subtitle="Só um instante…">
        <div className="flex items-center gap-2 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin text-brand" />
          Validando o link…
        </div>
      </AuthCard>
    );
  }

  if (state === "success") {
    return (
      <AuthCard
        title="E-mail confirmado"
        subtitle="Sua conta está ativa. Agora você já pode entrar."
        footer={
          <Link href="/login" className="font-semibold text-brand">
            Ir para o login
          </Link>
        }
      >
        <AuthMessage kind="success">
          <span className="flex items-center gap-2">
            <Check className="h-4 w-4" /> Tudo certo!
          </span>
        </AuthMessage>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Não foi possível confirmar"
      subtitle={
        state === "missing"
          ? "O link não contém um token de confirmação."
          : "O link pode ter expirado ou já ter sido usado."
      }
      footer={
        <Link href="/login" className="font-semibold text-brand">
          Voltar para o login
        </Link>
      }
    >
      <div className="flex flex-col gap-4">
        <AuthMessage kind="error">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4" /> Peça um novo link na tela de
            login.
          </span>
        </AuthMessage>
        <Link href="/login">
          <Button variant="secondary" className="w-full">
            Ir para o login e reenviar
          </Button>
        </Link>
      </div>
    </AuthCard>
  );
}
