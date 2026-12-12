"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, Plus, User, WifiOff, X } from "lucide-react";
import { Sidebar, SidebarContent } from "./Sidebar";
import { IconButton } from "./ui";
import { useUI } from "./ui-context";
import { useStore } from "@/lib/store";

function SyncToast() {
  const { syncError } = useStore();
  if (!syncError) return null;
  return (
    <div
      role="alert"
      className="fixed bottom-4 left-1/2 z-50 flex max-w-[90vw] -translate-x-1/2 items-center gap-3 rounded-lg border border-red/40 bg-red/15 px-4 py-2 text-xs font-semibold text-red backdrop-blur-sm"
    >
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>{syncError}</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="shrink-0 rounded-md border border-red/40 px-2 py-1 font-bold underline-offset-2 hover:bg-red/20"
      >
        Recarregar
      </button>
    </div>
  );
}

function MobileHeader({ onMenu }: { onMenu: () => void }) {
  const { openTransactionDialog } = useUI();
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-panel px-3 lg:hidden">
      <div className="flex items-center gap-2">
        <IconButton onClick={onMenu} aria-label="Abrir menu">
          <Menu className="h-5 w-5" />
        </IconButton>
        <Link href="/saldos" className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-brand text-xs font-black text-white">
            S
          </span>
          <span className="text-sm font-black tracking-tight">Stash</span>
        </Link>
      </div>
      <div className="flex items-center gap-1">
        <IconButton
          variant="primary"
          onClick={() => openTransactionDialog()}
          aria-label="Nova movimentação"
        >
          <Plus className="h-5 w-5" />
        </IconButton>
        <Link
          href="/conta"
          aria-label="Minha conta"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-ink"
        >
          <User className="h-5 w-5" />
        </Link>
      </div>
    </header>
  );
}

function Drawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <div
      className={`fixed inset-0 z-40 lg:hidden ${
        open ? "" : "pointer-events-none"
      }`}
      aria-hidden={!open}
    >
      <div
        className={`absolute inset-0 bg-black/60 transition-opacity ${
          open ? "opacity-100" : "opacity-0"
        }`}
        onClick={onClose}
      />
      <div
        className={`absolute inset-y-0 left-0 flex w-64 flex-col border-r border-line bg-panel transition-transform duration-200 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex shrink-0 justify-end px-3 pt-3">
          <IconButton onClick={onClose} aria-label="Fechar menu">
            <X className="h-4 w-4" />
          </IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <SidebarContent onNavigate={onClose} />
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [drawer, setDrawer] = useState(false);

  return (
    <>
      <div className="flex h-dvh overflow-hidden bg-bg">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <MobileHeader onMenu={() => setDrawer(true)} />
          <main className="flex min-h-0 flex-1 flex-col">{children}</main>
        </div>
      </div>
      <Drawer open={drawer} onClose={() => setDrawer(false)} />
      <SyncToast />
    </>
  );
}
