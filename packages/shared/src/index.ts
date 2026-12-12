import { z } from "zod";

export const BUCKETS = [
  "entradas",
  "saidas",
  "diarios",
  "economias",
  "cartao",
] as const;

export type Bucket = (typeof BUCKETS)[number];

export const BUCKET_LABELS: Record<Bucket, string> = {
  entradas: "entradas",
  saidas: "saídas",
  diarios: "diários",
  economias: "economias",
  cartao: "cartão",
};

export type RepeatKind = "none" | "installment" | "recurring";

export type RepeatUnit = "day" | "week" | "month";

export interface RepeatConfig {
  kind: RepeatKind;
  installments: number;
  unit: RepeatUnit;
  interval: number;
  occurrences: number;
  indefinite: boolean;
}

export interface Transaction {
  id: string;
  date: string; // yyyy-MM-dd
  bucket: Bucket;
  amount: number;
  title: string;
  description: string;
  tags: string[];
  cardId?: string;
  goalId?: string;
  createdAt: number;
  seriesId?: string;
  seriesKind?: "installment" | "recurring";
  seriesIndex?: number;
  seriesTotal?: number;
}

export interface Card {
  id: string;
  name: string;
  brand: string;
  limit: number;
  closingDay: number;
  dueDay: number;
  color: string;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
}

export interface Goal {
  id: string;
  name: string;
  target: number;
  color: string;
  createdAt: number;
}

export interface Settings {
  openingBalance: number;
  projectionMonths: number;
  horizonMonths: number;
}

export interface AppState {
  transactions: Transaction[];
  cards: Card[];
  tags: Tag[];
  goals: Goal[];
  settings: Settings;
}

export interface PublicUser {
  id: string;
  email: string;
  name: string | null;
  hasPassword: boolean;
  emailVerified: boolean;
}

/* ------------------------------------------------------------------ *
 * Cookies
 * Em produção usamos o prefixo `__Host-` (força Secure + Path=/ +
 * sem Domain), o que impede que um subdomínio comprometido
 * sobrescreva o cookie de sessão ("cookie tossing").
 * ------------------------------------------------------------------ */
const isProd = process.env.NODE_ENV === "production";

export const AUTH_COOKIE = isProd ? "__Host-fluxo_token" : "fluxo_token";
export const CSRF_COOKIE = isProd ? "__Host-fluxo_csrf" : "fluxo_csrf";

/* ------------------------------------------------------------------ *
 * Limites
 * ------------------------------------------------------------------ */
export const MAX_MONEY = 1_000_000_000; // R$ 1 bilhão
export const MAX_IMPORT_TRANSACTIONS = 20_000;
export const MAX_IMPORT_CARDS = 500;
export const MAX_IMPORT_TAGS = 500;
export const MAX_IMPORT_GOALS = 200;
export const MAX_BULK_ITEMS = 500;

/** Número de dinheiro: finito, com limite e no máximo 2 casas decimais. */
export const moneySchema = z
  .number()
  .finite("Valor inválido")
  .min(-MAX_MONEY, "Valor muito baixo")
  .max(MAX_MONEY, "Valor muito alto")
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, {
    message: "Use no máximo 2 casas decimais",
  });

export const positiveMoneySchema = moneySchema.refine((v) => v > 0, {
  message: "O valor deve ser maior que zero",
});

export const nonNegativeMoneySchema = moneySchema.refine((v) => v >= 0, {
  message: "O valor não pode ser negativo",
});

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return (
      !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }, "Data inválida");

const idSchema = z.string().min(1).max(64);

export const bucketSchema = z.enum(BUCKETS);

export const transactionInputSchema = z.object({
  id: z.string().optional(),
  date: isoDateSchema,
  bucket: bucketSchema,
  amount: positiveMoneySchema,
  title: z.string().min(1).max(120),
  description: z.string().max(500).optional().default(""),
  tags: z.array(z.string().min(1).max(64)).max(20).default([]),
  cardId: z.string().max(64).nullish(),
  goalId: z.string().max(64).nullish(),
  seriesId: z.string().max(64).nullish(),
  seriesKind: z.enum(["installment", "recurring"]).nullish(),
  seriesIndex: z.number().int().min(1).max(1000).nullish(),
  seriesTotal: z.number().int().min(1).max(1000).nullish(),
});
export type TransactionInput = z.infer<typeof transactionInputSchema>;

export const cardInputSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(80),
  brand: z.string().min(1).max(40),
  limit: nonNegativeMoneySchema,
  closingDay: z.number().int().min(1).max(31),
  dueDay: z.number().int().min(1).max(31),
  color: z.string().min(1).max(40),
});
export type CardInput = z.infer<typeof cardInputSchema>;

export const tagInputSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(40),
  color: z.string().min(1).max(40),
});
export type TagInput = z.infer<typeof tagInputSchema>;

export const goalInputSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(80),
  target: positiveMoneySchema,
  color: z.string().min(1).max(40),
});
export type GoalInput = z.infer<typeof goalInputSchema>;

export const settingsInputSchema = z.object({
  openingBalance: moneySchema,
  projectionMonths: z.number().int().min(1).max(60),
  horizonMonths: z.number().int().min(1).max(60),
});
export type SettingsInput = z.infer<typeof settingsInputSchema>;

/* ------------------------------------------------------------------ *
 * Importação / exportação
 * ------------------------------------------------------------------ */
export const importTransactionSchema = transactionInputSchema.extend({
  id: idSchema,
});

export const importCardSchema = cardInputSchema.extend({ id: idSchema });
export const importTagSchema = tagInputSchema.extend({ id: idSchema });
export const importGoalSchema = goalInputSchema.extend({ id: idSchema });

export const appStateSchema = z.object({
  transactions: z
    .array(importTransactionSchema)
    .max(MAX_IMPORT_TRANSACTIONS)
    .default([]),
  cards: z.array(importCardSchema).max(MAX_IMPORT_CARDS).default([]),
  tags: z.array(importTagSchema).max(MAX_IMPORT_TAGS).default([]),
  goals: z.array(importGoalSchema).max(MAX_IMPORT_GOALS).default([]),
  settings: settingsInputSchema.partial().optional(),
});
export type AppStateInput = z.infer<typeof appStateSchema>;

export const bulkTransactionsSchema = z.object({
  items: z
    .array(transactionInputSchema)
    .min(1, "Envie ao menos um lançamento")
    .max(MAX_BULK_ITEMS, "Muitos lançamentos de uma vez"),
});

/* ------------------------------------------------------------------ *
 * Autenticação
 * ------------------------------------------------------------------ */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Informe o e-mail")
  .max(254, "E-mail muito longo")
  .email("E-mail inválido");

export const passwordSchema = z
  .string()
  .min(8, "Mínimo de 8 caracteres")
  .max(100, "Máximo de 100 caracteres")
  .regex(/[A-Za-z]/, "Inclua ao menos uma letra")
  .regex(/[0-9]/, "Inclua ao menos um número");

export interface PasswordRule {
  key: string;
  label: string;
  test: (value: string) => boolean;
}

export const PASSWORD_RULES: PasswordRule[] = [
  { key: "length", label: "Pelo menos 8 caracteres", test: (v) => v.length >= 8 },
  { key: "letter", label: "Uma letra", test: (v) => /[A-Za-z]/.test(v) },
  { key: "number", label: "Um número", test: (v) => /[0-9]/.test(v) },
];

export function passwordIsValid(value: string): boolean {
  return PASSWORD_RULES.every((r) => r.test(value));
}

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: z.string().trim().min(2, "Nome muito curto").max(80).optional(),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Informe a senha").max(100),
});

export const setPasswordSchema = z.object({
  currentPassword: z.string().max(100).optional(),
  password: passwordSchema,
});

/** Token opaco enviado por e-mail (base64url de 32 bytes). */
export const tokenSchema = z
  .string()
  .min(32, "Token inválido")
  .max(200, "Token inválido")
  .regex(/^[A-Za-z0-9_-]+$/, "Token inválido");

export const verifyEmailSchema = z.object({ token: tokenSchema });

export const resendVerificationSchema = z.object({ email: emailSchema });

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z.object({
  token: tokenSchema,
  password: passwordSchema,
});

export const deleteAccountSchema = z.object({
  confirmEmail: emailSchema,
  password: z.string().max(100).optional(),
});

export const DEFAULT_SETTINGS: Settings = {
  openingBalance: 0,
  projectionMonths: 12,
  horizonMonths: 12,
};
