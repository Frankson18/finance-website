"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { CSRF_COOKIE, PublicUser } from "@stash/shared";
import { api, UNAUTHORIZED_EVENT } from "./api";

export interface RegisterResult {
  /** Só existe em desenvolvimento sem SMTP (para testar o fluxo). */
  devLink?: string;
  /** Conta já liberada pela allowlist `AUTO_VERIFY_EMAILS` (sem e-mail). */
  verified?: boolean;
}

interface AuthValue {
  user: PublicUser | null;
  ready: boolean;
  providers: { captcha: boolean; mail: boolean };
  login: (
    email: string,
    password: string,
    captchaToken?: string,
  ) => Promise<void>;
  register: (
    email: string,
    password: string,
    name?: string,
    captchaToken?: string,
  ) => Promise<RegisterResult>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  verifyEmail: (token: string) => Promise<void>;
  resendVerification: (email: string) => Promise<RegisterResult>;
  forgotPassword: (email: string) => Promise<RegisterResult>;
  resetPassword: (token: string, password: string) => Promise<void>;
  deleteAccount: (confirmEmail: string, password?: string) => Promise<void>;
  reload: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [ready, setReady] = useState(false);
  const [providers, setProviders] = useState({ captcha: false, mail: false });

  useEffect(() => {
    api<{ captcha: boolean; mail: boolean }>("/api/auth/providers")
      .then((p) => setProviders({ captcha: p.captcha, mail: p.mail }))
      .catch(() => setProviders({ captcha: false, mail: false }));
  }, []);

  useEffect(() => {
    const handler = () => setUser(null);
    window.addEventListener(UNAUTHORIZED_EVENT, handler);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handler);
  }, []);

  const reload = useCallback(async () => {
    // Sem o cookie CSRF (não httpOnly) não existe sessão: evita um 401
    // desnecessário em toda visita anônima.
    if (typeof document !== "undefined") {
      const hasHint = document.cookie
        .split("; ")
        .some((entry) => entry.startsWith(`${CSRF_COOKIE}=`));
      if (!hasHint) {
        setUser(null);
        setReady(true);
        return;
      }
    }
    try {
      const res = await api<{ user: PublicUser }>("/api/auth/me");
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const login = useCallback(
    async (email: string, password: string, captchaToken?: string) => {
      const res = await api<{ user: PublicUser }>("/api/auth/login", {
        method: "POST",
        body: { email, password, captchaToken },
      });
      setUser(res.user);
    },
    [],
  );

  const register = useCallback(
    async (
      email: string,
      password: string,
      name?: string,
      captchaToken?: string,
    ) => {
      return api<RegisterResult>("/api/auth/register", {
        method: "POST",
        body: { email, password, name, captchaToken },
      });
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {
      /* a sessão local é encerrada de qualquer forma */
    }
    setUser(null);
  }, []);

  const logoutAll = useCallback(async () => {
    try {
      await api("/api/auth/logout-all", { method: "POST" });
    } catch {
      /* ignora */
    }
    setUser(null);
  }, []);

  const verifyEmail = useCallback(async (token: string) => {
    await api("/api/auth/verify-email", { method: "POST", body: { token } });
  }, []);

  const resendVerification = useCallback(async (email: string) => {
    return api<RegisterResult>("/api/auth/resend-verification", {
      method: "POST",
      body: { email },
    });
  }, []);

  const forgotPassword = useCallback(async (email: string) => {
    return api<RegisterResult>("/api/auth/forgot-password", {
      method: "POST",
      body: { email },
    });
  }, []);

  const resetPassword = useCallback(async (token: string, password: string) => {
    await api("/api/auth/reset-password", {
      method: "POST",
      body: { token, password },
    });
  }, []);

  const deleteAccount = useCallback(
    async (confirmEmail: string, password?: string) => {
      await api("/api/auth/account", {
        method: "DELETE",
        body: { confirmEmail, password },
      });
      setUser(null);
    },
    [],
  );

  const value = useMemo<AuthValue>(
    () => ({
      user,
      ready,
      providers,
      login,
      register,
      logout,
      logoutAll,
      verifyEmail,
      resendVerification,
      forgotPassword,
      resetPassword,
      deleteAccount,
      reload,
    }),
    [
      user,
      ready,
      providers,
      login,
      register,
      logout,
      logoutAll,
      verifyEmail,
      resendVerification,
      forgotPassword,
      resetPassword,
      deleteAccount,
      reload,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
