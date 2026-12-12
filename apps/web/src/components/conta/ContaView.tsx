"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  Database,
  Download,
  LogOut,
  MailCheck,
  RotateCcw,
  Shield,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { passwordIsValid, PASSWORD_RULES } from "@fluxo/shared";
import { useStore } from "@/lib/store";
import { useAuth } from "@/lib/auth";
import { ApiError, api } from "@/lib/api";
import { AppState } from "@/lib/types";
import { plural } from "@/lib/format";
import { Button, ConfirmDialog, Field, Input, Modal, cx } from "../ui";
import { MoneyInput } from "../MoneyInput";
import { PasswordInput } from "../PasswordInput";
import { ThemeToggle } from "../ThemeToggle";
import { PageBody, PageHeader } from "../PageHeader";

export function ContaView() {
  const { state, updateSettings, reset, importState } = useStore();
  const { user, logout, logoutAll, resendVerification } = useAuth();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "import" | "reset" | "logoutAll">(
    null,
  );
  const [confirmReset, setConfirmReset] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [resend, setResend] = useState<"idle" | "sending" | "sent">("idle");

  function notify(text: string, kind: "ok" | "error" = "ok") {
    setMessage(kind === "ok" ? text : null);
    setError(kind === "error" ? text : null);
    window.setTimeout(() => {
      setMessage(null);
      setError(null);
    }, 6000);
  }

  function exportData() {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fluxo-financas-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify("Dados exportados com sucesso.");
  }

  function onImport(file: File) {
    const reader = new FileReader();
    reader.onload = async () => {
      setBusy("import");
      try {
        const parsed = JSON.parse(String(reader.result)) as AppState;
        await importState(parsed);
        notify("Dados importados com sucesso.");
      } catch (err) {
        const code = err instanceof ApiError ? err.code : "";
        notify(
          code === "invalid_import"
            ? "Arquivo inválido ou incompatível. Nada foi alterado."
            : code === "duplicate_ids"
              ? "O arquivo tem registros com o mesmo id. Nada foi alterado."
              : "Não foi possível importar. Nada foi alterado.",
          "error",
        );
      } finally {
        setBusy(null);
      }
    };
    reader.readAsText(file);
  }

  async function restoreExample() {
    setConfirmReset(false);
    setBusy("reset");
    try {
      await reset();
      notify("Dados de exemplo restaurados.");
    } catch {
      notify("Não foi possível restaurar. Nada foi alterado.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function handleLogoutAll() {
    setBusy("logoutAll");
    await logoutAll();
    router.replace("/login");
  }

  async function handleResend() {
    if (!user) return;
    setResend("sending");
    await resendVerification(user.email).catch(() => undefined);
    setResend("sent");
  }

  return (
    <>
      <PageHeader title="conta" subtitle="Sua conta e preferências" />
      <PageBody className="p-4 sm:p-6">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
          <section className="flex items-center gap-4 rounded-xl border border-line bg-panel p-5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand text-lg font-black text-white">
              {(user?.name?.trim()?.[0] ?? user?.email?.[0] ?? "?").toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-ink">
                {user?.name?.trim() || "Sem nome"}
              </p>
              <p className="truncate text-xs text-muted">{user?.email}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {user?.emailVerified ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
                    <ShieldCheck className="h-3 w-3" /> E-mail confirmado
                  </span>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-full bg-red/10 px-2 py-0.5 text-[11px] font-semibold text-red">
                      <AlertTriangle className="h-3 w-3" /> E-mail não confirmado
                    </span>
                    <button
                      type="button"
                      onClick={handleResend}
                      disabled={resend !== "idle"}
                      className="text-[11px] font-semibold text-brand underline-offset-2 hover:underline disabled:opacity-50"
                    >
                      {resend === "sent"
                        ? "Link enviado"
                        : resend === "sending"
                          ? "Enviando…"
                          : "Reenviar confirmação"}
                    </button>
                  </>
                )}
              </div>
            </div>
            <Button variant="outline" onClick={() => void logout()}>
              <LogOut className="h-4 w-4" /> Sair
            </Button>
          </section>

          <section className="rounded-xl border border-line bg-panel p-5">
            <h2 className="text-sm font-bold">Aparência</h2>
            <p className="mt-1 mb-4 text-xs text-muted">
              Escolha o tema da interface. “Sistema” segue a preferência do seu
              dispositivo.
            </p>
            <ThemeToggle />
          </section>

          <PasswordCard />

          <section className="rounded-xl border border-line bg-panel p-5">
            <h2 className="text-sm font-bold">Saldo inicial</h2>
            <p className="mt-1 mb-4 text-xs text-muted">
              Valor que existia na sua conta antes do primeiro lançamento. Base
              de todo o cálculo de saldos.
            </p>
            <div className="max-w-xs">
              <Field label="Saldo inicial">
                <MoneyInput
                  value={state.settings.openingBalance}
                  onChange={(openingBalance) =>
                    updateSettings({ openingBalance })
                  }
                />
              </Field>
            </div>
          </section>

          <section className="rounded-xl border border-line bg-panel p-5">
            <h2 className="text-sm font-bold">Horizonte</h2>
            <p className="mt-1 mb-4 text-xs text-muted">
              Quantos meses a projeção de saldo futuro deve cobrir.
            </p>
            <div className="max-w-xs">
              <Field label="Meses projetados">
                <Input
                  type="number"
                  min={1}
                  max={36}
                  value={state.settings.horizonMonths}
                  onChange={(e) =>
                    updateSettings({
                      horizonMonths: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                />
              </Field>
            </div>
          </section>

          <section className="rounded-xl border border-line bg-panel p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              <Database className="h-4 w-4 text-brand" /> Dados
            </h2>
            <p className="mt-1 mb-4 text-xs text-muted">
              Seus dados ficam salvos na sua conta. Exporte para backup ou
              importe de outro dispositivo. A importação substitui tudo o que
              existe hoje.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={exportData}>
                <Download className="h-4 w-4" /> Exportar JSON
              </Button>
              <Button
                variant="secondary"
                disabled={busy !== null}
                onClick={() => fileRef.current?.click()}
              >
                <Upload className="h-4 w-4" />
                {busy === "import" ? "Importando…" : "Importar JSON"}
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImport(file);
                  e.target.value = "";
                }}
              />
              <Button
                variant="danger"
                disabled={busy !== null}
                onClick={() => setConfirmReset(true)}
              >
                <RotateCcw className="h-4 w-4" /> Restaurar exemplo
              </Button>
            </div>
            {message && (
              <p className="mt-4 rounded-lg border border-line-soft bg-raised/40 px-3 py-2 text-xs text-muted">
                {message}
              </p>
            )}
            {error && (
              <p className="mt-4 rounded-lg border border-line-soft bg-red/10 px-3 py-2 text-xs text-red">
                {error}
              </p>
            )}
          </section>

          <section className="rounded-xl border border-line bg-panel p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              <Shield className="h-4 w-4 text-brand" /> Segurança
            </h2>
            <p className="mt-1 mb-4 text-xs text-muted">
              Encerra a sessão em todos os dispositivos, inclusive neste. Use se
              desconfiar que alguém acessou sua conta.
            </p>
            <Button
              variant="secondary"
              disabled={busy !== null}
              onClick={handleLogoutAll}
            >
              <LogOut className="h-4 w-4" />
              {busy === "logoutAll"
                ? "Encerrando…"
                : "Sair de todos os dispositivos"}
            </Button>
          </section>

          <section className="rounded-xl border border-red/40 bg-panel p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-red">
              <Trash2 className="h-4 w-4" /> Excluir conta
            </h2>
            <p className="mt-1 mb-4 text-xs text-muted">
              Apaga permanentemente sua conta e todos os lançamentos, cartões,
              tags e metas. Não há como recuperar depois.
            </p>
            <Button variant="danger" onClick={() => setDeleteOpen(true)}>
              <Trash2 className="h-4 w-4" /> Excluir minha conta
            </Button>
          </section>

          <p className="text-center text-xs text-muted">
            {state.transactions.length}{" "}
            {plural(
              state.transactions.length,
              "movimentação",
              "movimentações",
            )}{" "}
            · {state.cards.length}{" "}
            {plural(state.cards.length, "cartão", "cartões")} ·{" "}
            {state.tags.length} {plural(state.tags.length, "tag", "tags")}
          </p>
        </div>
      </PageBody>

      <ConfirmDialog
        open={confirmReset}
        title="Restaurar dados de exemplo?"
        description="Isso substitui todos os seus dados reais por lançamentos de demonstração."
        confirmLabel="Substituir tudo"
        onCancel={() => setConfirmReset(false)}
        onConfirm={restoreExample}
      />

      <DeleteAccountDialog
        open={deleteOpen}
        email={user?.email ?? ""}
        onClose={() => setDeleteOpen(false)}
        onDeleted={() => router.replace("/login?deleted=1")}
      />
    </>
  );
}

function DeleteAccountDialog({
  open,
  email,
  onClose,
  onDeleted,
}: {
  open: boolean;
  email: string;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { deleteAccount } = useAuth();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const canDelete = confirmation.trim().toLowerCase() === email && !loading;

  async function submit() {
    if (!canDelete) return;
    setError(null);
    setLoading(true);
    try {
      await deleteAccount(email, password || undefined);
      onDeleted();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "";
      setError(
        code === "invalid_credentials"
          ? "Senha incorreta."
          : code === "email_mismatch"
            ? "O e-mail digitado não confere."
            : code === "password_required"
              ? "Informe sua senha."
              : "Não foi possível excluir a conta. Tente novamente.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Excluir conta"
      description="Esta ação é permanente e não pode ser desfeita."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            onClick={submit}
            disabled={!canDelete}
          >
            {loading ? "Excluindo…" : "Excluir definitivamente"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Sua senha" hint="Confirme que é você.">
          <PasswordInput
            value={password}
            autoComplete="current-password"
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
        </Field>
        <Field
          label="Digite seu e-mail para confirmar"
          hint={`Digite exatamente: ${email}`}
        >
          <Input
            value={confirmation}
            autoComplete="off"
            onChange={(e) => setConfirmation(e.target.value)}
            placeholder={email}
          />
        </Field>
        {error && (
          <p className="rounded-lg border border-line-soft bg-red/10 px-3 py-2 text-xs text-red">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

function PasswordCard() {
  const { user } = useAuth();
  const hasPassword = Boolean(user?.hasPassword);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const valid =
    passwordIsValid(password) &&
    confirm === password &&
    (!hasPassword || current.length > 0);

  async function submit() {
    if (!valid) return;
    setError(null);
    setMsg(null);
    setLoading(true);
    try {
      await api("/api/auth/password", {
        method: "POST",
        body: {
          currentPassword: hasPassword ? current : undefined,
          password,
        },
      });
      setMsg(hasPassword ? "Senha alterada." : "Senha definida.");
      setCurrent("");
      setPassword("");
      setConfirm("");
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "";
      setError(
        code === "pwned_password"
          ? "Essa senha apareceu em vazamentos. Escolha outra."
          : code === "invalid_credentials"
            ? "Senha atual incorreta."
            : code === "current_required"
              ? "Informe a senha atual."
              : "Não foi possível salvar. Verifique os requisitos.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="rounded-xl border border-line bg-panel p-5">
      <h2 className="flex items-center gap-2 text-sm font-bold">
        <Shield className="h-4 w-4 text-brand" />{" "}
        {hasPassword ? "Alterar senha" : "Definir senha"}
      </h2>
      <p className="mt-1 mb-4 text-xs text-muted">
        Ao trocar a senha, as sessões dos outros dispositivos são encerradas.
      </p>
      <div className="flex max-w-md flex-col gap-4">
        {hasPassword && (
          <Field label="Senha atual">
            <PasswordInput
              value={current}
              autoComplete="current-password"
              onChange={(e) => setCurrent(e.target.value)}
            />
          </Field>
        )}
        <Field label={hasPassword ? "Nova senha" : "Senha"}>
          <PasswordInput
            value={password}
            autoComplete="new-password"
            onChange={(e) => setPassword(e.target.value)}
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
            value={confirm}
            autoComplete="new-password"
            onChange={(e) => setConfirm(e.target.value)}
          />
        </Field>
        {error && (
          <p className="rounded-lg border border-line-soft bg-red/10 px-3 py-2 text-xs text-red">
            {error}
          </p>
        )}
        {msg && (
          <p className="flex items-center gap-2 rounded-lg border border-line-soft bg-brand/10 px-3 py-2 text-xs text-brand">
            <MailCheck className="h-3 w-3" /> {msg}
          </p>
        )}
        <Button onClick={submit} disabled={!valid || loading} className="w-fit">
          <Check className="h-4 w-4" />{" "}
          {hasPassword ? "Alterar senha" : "Definir senha"}
        </Button>
      </div>
    </section>
  );
}
