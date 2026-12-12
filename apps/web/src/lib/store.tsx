"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AppState,
  Card,
  Goal,
  Settings,
  Tag,
  Transaction,
} from "@fluxo/shared";
import { ApiError, api } from "./api";
import { useAuth } from "./auth";
import { makeId, seedState } from "./seed";

const EMPTY: AppState = {
  transactions: [],
  cards: [],
  tags: [],
  goals: [],
  settings: { openingBalance: 0, projectionMonths: 12, horizonMonths: 12 },
};

/** `null` limpa a referência no servidor (undefined seria omitido no JSON). */
export type TransactionPatch = Partial<
  Omit<Transaction, "cardId" | "goalId">
> & {
  cardId?: string | null;
  goalId?: string | null;
};

interface StoreValue {
  ready: boolean;
  state: AppState;
  syncError: string | null;
  addTransaction: (input: Omit<Transaction, "id" | "createdAt">) => Transaction;
  addTransactions: (
    inputs: Omit<Transaction, "id" | "createdAt">[],
  ) => Transaction[];
  updateTransaction: (id: string, patch: TransactionPatch) => void;
  deleteTransaction: (id: string) => void;
  addCard: (input: Omit<Card, "id">) => Card;
  updateCard: (id: string, patch: Partial<Card>) => void;
  deleteCard: (id: string) => void;
  addTag: (name: string, color: string) => Tag;
  updateTag: (id: string, patch: Partial<Tag>) => void;
  deleteTag: (id: string) => void;
  addGoal: (input: Omit<Goal, "id" | "createdAt">) => Goal;
  updateGoal: (id: string, patch: Partial<Goal>) => void;
  deleteGoal: (id: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  reset: () => Promise<void>;
  importState: (next: AppState) => Promise<void>;
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const { user, ready: authReady } = useAuth();
  const [state, setState] = useState<AppState>(EMPTY);
  const [ready, setReady] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Espelho do estado atual: permite tirar um snapshot antes de cada
  // atualização otimista e restaurá-lo se o servidor recusar.
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setState(EMPTY);
      setReady(true);
      return;
    }
    let active = true;
    setReady(false);
    api<AppState>("/api/state")
      .then((data) => {
        if (!active) return;
        setState(data);
        setReady(true);
      })
      .catch(() => {
        if (!active) return;
        setState(EMPTY);
        setReady(true);
      });
    return () => {
      active = false;
    };
  }, [user, authReady]);

  const showSyncError = useCallback((message: string) => {
    setSyncError(message);
    window.setTimeout(() => setSyncError(null), 8000);
  }, []);

  /**
   * Envia a mutação e desfaz a atualização otimista se ela falhar.
   * Sem retry automático: repetir um POST poderia duplicar lançamentos.
   */
  const fire = useCallback(
    (path: string, method: string, body: unknown, snapshot: AppState) => {
      api(path, { method, body }).catch((err: unknown) => {
        const code = err instanceof ApiError ? err.code : "";
        if (code === "unauthorized") return;
        setState(snapshot);
        showSyncError(
          code === "network"
            ? "Sem conexão — a alteração foi desfeita."
            : "Não foi possível salvar — a alteração foi desfeita.",
        );
      });
    },
    [showSyncError],
  );

  const commit = useCallback(
    (next: AppState, path: string, method: string, body: unknown) => {
      const snapshot = stateRef.current;
      setState(next);
      fire(path, method, body, snapshot);
    },
    [fire],
  );

  const addTransaction = useCallback<StoreValue["addTransaction"]>(
    (input) => {
      const tx: Transaction = {
        ...input,
        id: makeId("tx"),
        createdAt: Date.now(),
      };
      const current = stateRef.current;
      commit(
        { ...current, transactions: [tx, ...current.transactions] },
        "/api/transactions",
        "POST",
        tx,
      );
      return tx;
    },
    [commit],
  );

  const addTransactions = useCallback<StoreValue["addTransactions"]>(
    (inputs) => {
      const txs: Transaction[] = inputs.map((input) => ({
        ...input,
        id: makeId("tx"),
        createdAt: Date.now(),
      }));
      const current = stateRef.current;
      commit(
        { ...current, transactions: [...txs, ...current.transactions] },
        "/api/transactions/bulk",
        "POST",
        { items: txs },
      );
      return txs;
    },
    [commit],
  );

  const updateTransaction = useCallback<StoreValue["updateTransaction"]>(
    (id, patch) => {
      const current = stateRef.current;
      const next: AppState = {
        ...current,
        transactions: current.transactions.map((t) => {
          if (t.id !== id) return t;
          return {
            ...t,
            ...patch,
            cardId: "cardId" in patch ? (patch.cardId ?? undefined) : t.cardId,
            goalId: "goalId" in patch ? (patch.goalId ?? undefined) : t.goalId,
          };
        }),
      };
      commit(next, `/api/transactions/${id}`, "PATCH", patch);
    },
    [commit],
  );

  const deleteTransaction = useCallback<StoreValue["deleteTransaction"]>(
    (id) => {
      const current = stateRef.current;
      commit(
        {
          ...current,
          transactions: current.transactions.filter((t) => t.id !== id),
        },
        `/api/transactions/${id}`,
        "DELETE",
        undefined,
      );
    },
    [commit],
  );

  const addCard = useCallback<StoreValue["addCard"]>(
    (input) => {
      const card: Card = { ...input, id: makeId("card") };
      const current = stateRef.current;
      commit(
        { ...current, cards: [...current.cards, card] },
        "/api/cards",
        "POST",
        card,
      );
      return card;
    },
    [commit],
  );

  const updateCard = useCallback<StoreValue["updateCard"]>(
    (id, patch) => {
      const current = stateRef.current;
      commit(
        {
          ...current,
          cards: current.cards.map((c) =>
            c.id === id ? { ...c, ...patch } : c,
          ),
        },
        `/api/cards/${id}`,
        "PATCH",
        patch,
      );
    },
    [commit],
  );

  const deleteCard = useCallback<StoreValue["deleteCard"]>(
    (id) => {
      const current = stateRef.current;
      commit(
        {
          ...current,
          cards: current.cards.filter((c) => c.id !== id),
          transactions: current.transactions.map((t) =>
            t.cardId === id ? { ...t, cardId: undefined } : t,
          ),
        },
        `/api/cards/${id}`,
        "DELETE",
        undefined,
      );
    },
    [commit],
  );

  const addTag = useCallback<StoreValue["addTag"]>(
    (name, color) => {
      const tag: Tag = { id: makeId("tag"), name: name.trim(), color };
      const current = stateRef.current;
      commit(
        { ...current, tags: [...current.tags, tag] },
        "/api/tags",
        "POST",
        tag,
      );
      return tag;
    },
    [commit],
  );

  const updateTag = useCallback<StoreValue["updateTag"]>(
    (id, patch) => {
      const current = stateRef.current;
      commit(
        {
          ...current,
          tags: current.tags.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        },
        `/api/tags/${id}`,
        "PATCH",
        patch,
      );
    },
    [commit],
  );

  const deleteTag = useCallback<StoreValue["deleteTag"]>(
    (id) => {
      const current = stateRef.current;
      commit(
        {
          ...current,
          tags: current.tags.filter((t) => t.id !== id),
          transactions: current.transactions.map((t) => ({
            ...t,
            tags: t.tags.filter((tagId) => tagId !== id),
          })),
        },
        `/api/tags/${id}`,
        "DELETE",
        undefined,
      );
    },
    [commit],
  );

  const addGoal = useCallback<StoreValue["addGoal"]>(
    (input) => {
      const goal: Goal = {
        ...input,
        id: makeId("goal"),
        createdAt: Date.now(),
      };
      const current = stateRef.current;
      commit(
        { ...current, goals: [...current.goals, goal] },
        "/api/goals",
        "POST",
        goal,
      );
      return goal;
    },
    [commit],
  );

  const updateGoal = useCallback<StoreValue["updateGoal"]>(
    (id, patch) => {
      const current = stateRef.current;
      commit(
        {
          ...current,
          goals: current.goals.map((g) =>
            g.id === id ? { ...g, ...patch } : g,
          ),
        },
        `/api/goals/${id}`,
        "PATCH",
        patch,
      );
    },
    [commit],
  );

  const deleteGoal = useCallback<StoreValue["deleteGoal"]>(
    (id) => {
      const current = stateRef.current;
      commit(
        {
          ...current,
          goals: current.goals.filter((g) => g.id !== id),
          transactions: current.transactions.map((t) =>
            t.goalId === id ? { ...t, goalId: undefined } : t,
          ),
        },
        `/api/goals/${id}`,
        "DELETE",
        undefined,
      );
    },
    [commit],
  );

  const updateSettings = useCallback<StoreValue["updateSettings"]>(
    (patch) => {
      const current = stateRef.current;
      commit(
        { ...current, settings: { ...current.settings, ...patch } },
        "/api/settings",
        "PATCH",
        patch,
      );
    },
    [commit],
  );

  const importState = useCallback<StoreValue["importState"]>(async (next) => {
    const snapshot = stateRef.current;
    setState(next);
    try {
      const data = await api<AppState>("/api/import", {
        method: "PUT",
        body: next,
      });
      setState(data);
    } catch (err) {
      setState(snapshot);
      throw err;
    }
  }, []);

  const reset = useCallback(async () => {
    await importState(seedState());
  }, [importState]);

  const value = useMemo<StoreValue>(
    () => ({
      ready,
      state,
      syncError,
      addTransaction,
      addTransactions,
      updateTransaction,
      deleteTransaction,
      addCard,
      updateCard,
      deleteCard,
      addTag,
      updateTag,
      deleteTag,
      addGoal,
      updateGoal,
      deleteGoal,
      updateSettings,
      reset,
      importState,
    }),
    [
      ready,
      state,
      syncError,
      addTransaction,
      addTransactions,
      updateTransaction,
      deleteTransaction,
      addCard,
      updateCard,
      deleteCard,
      addTag,
      updateTag,
      deleteTag,
      addGoal,
      updateGoal,
      deleteGoal,
      updateSettings,
      reset,
      importState,
    ],
  );

  return (
    <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
  );
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used within StoreProvider");
  return ctx;
}
