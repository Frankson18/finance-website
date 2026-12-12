"use client";

import Link from "next/link";
import type { ReactNode } from "react";

export function AuthCard({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg p-4">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-panel p-6">
        <Link href="/" className="mb-6 flex w-fit items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-sm font-black text-white">
            F
          </span>
          <span className="text-lg font-black tracking-tight">Fluxo</span>
        </Link>
        <h1 className="text-xl font-bold">{title}</h1>
        {subtitle && <p className="mt-1 mb-5 text-sm text-muted">{subtitle}</p>}
        {children}
        {footer && (
          <div className="mt-6 text-center text-sm text-muted">{footer}</div>
        )}
      </div>
    </div>
  );
}

export function AuthMessage({
  kind,
  children,
}: {
  kind: "error" | "success" | "info";
  children: ReactNode;
}) {
  const styles = {
    error: "border-line-soft bg-red/10 text-red",
    success: "border-brand/40 bg-brand/10 text-brand",
    info: "border-line-soft bg-raised/40 text-muted",
  } as const;
  return (
    <p
      role={kind === "error" ? "alert" : "status"}
      className={`rounded-lg border px-3 py-2 text-xs ${styles[kind]}`}
    >
      {children}
    </p>
  );
}
