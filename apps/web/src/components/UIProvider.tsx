"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Card } from "@/lib/types";
import { TransactionDialog } from "./TransactionDialog";
import { CardDialog } from "./CardDialog";
import {
  TransactionPrefill,
  UIContext,
  UIContextValue,
} from "./ui-context";

export function UIProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [txOpen, setTxOpen] = useState(false);
  const [txPrefill, setTxPrefill] = useState<TransactionPrefill | undefined>();
  const [cardOpen, setCardOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<Card | null>(null);

  // Os diálogos vivem no layout, que sobrevive à navegação. Sem isso, um link
  // dentro do diálogo (ex.: "gerenciar tags") trocava de página e o modal
  // continuava aberto por cima da nova tela.
  const previousPath = useRef(pathname);
  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    setTxOpen(false);
    setCardOpen(false);
  }, [pathname]);

  const openTransactionDialog = useCallback(
    (prefill?: TransactionPrefill) => {
      setTxPrefill(prefill);
      setTxOpen(true);
    },
    [],
  );

  const closeTransactionDialog = useCallback(() => setTxOpen(false), []);

  const openCardDialog = useCallback((card?: Card | null) => {
    setEditingCard(card ?? null);
    setCardOpen(true);
  }, []);

  const closeCardDialog = useCallback(() => setCardOpen(false), []);

  const goToToday = useCallback(() => {
    router.push("/saldos");
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent("stash:today"));
    }, 60);
  }, [router]);

  const value = useMemo<UIContextValue>(
    () => ({
      openTransactionDialog,
      closeTransactionDialog,
      openCardDialog,
      closeCardDialog,
      goToToday,
    }),
    [
      openTransactionDialog,
      closeTransactionDialog,
      openCardDialog,
      closeCardDialog,
      goToToday,
    ],
  );

  return (
    <UIContext.Provider value={value}>
      {children}
      <TransactionDialog open={txOpen} prefill={txPrefill} onClose={closeTransactionDialog} />
      <CardDialog open={cardOpen} card={editingCard} onClose={closeCardDialog} />
    </UIContext.Provider>
  );
}
