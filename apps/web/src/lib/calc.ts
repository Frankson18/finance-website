import {
  addMonths,
  endOfMonth,
  format,
  isAfter,
  isBefore,
  parseISO,
  startOfMonth,
} from "date-fns";
import { BUCKETS, Bucket, Card, Transaction } from "./types";
import { monthDays, toISODate } from "./date";

export type BucketTotals = Record<Bucket, number>;

/**
 * Arredonda para centavos. Dinheiro é guardado em NUMERIC(14,2) no banco,
 * mas somas no cliente ainda usam float — sem isso, 0.1 + 0.2 vira
 * 0.30000000000000004 e o saldo acumula centavos fantasma.
 */
export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Math.sign(value) * 1e-9) * 100) / 100;
}

export function emptyBucketTotals(): BucketTotals {
  return { entradas: 0, saidas: 0, diarios: 0, economias: 0, cartao: 0 };
}

export function netOf(totals: BucketTotals): number {
  return round2(
    totals.entradas -
      totals.saidas -
      totals.diarios -
      totals.economias -
      totals.cartao,
  );
}

export function cardMapOf(cards: readonly Card[]): Map<string, Card> {
  return new Map(cards.map((card) => [card.id, card]));
}

/**
 * Data em que a transação entra no saldo/planilha. Compras no cartão contam
 * no dia do vencimento (pagamento) da fatura a que pertencem.
 */
export function effectiveDate(
  t: Transaction,
  cards: Map<string, Card>,
): string {
  if (t.bucket !== "cartao" || !t.cardId) return t.date;
  const card = cards.get(t.cardId);
  if (!card) return t.date;
  const reference = invoiceReferenceDate(card, t.date);
  return toISODate(invoiceDueDate(card, reference));
}

export function sumTransactions(transactions: Transaction[]): BucketTotals {
  const totals = emptyBucketTotals();
  for (const t of transactions) {
    totals[t.bucket] = round2(totals[t.bucket] + t.amount);
  }
  return totals;
}

export function balanceBefore(
  transactions: Transaction[],
  openingBalance: number,
  isoExclusive: string,
  cards: readonly Card[] = [],
): number {
  const map = cardMapOf(cards);
  const before = transactions.filter(
    (t) => effectiveDate(t, map) < isoExclusive,
  );
  return round2(openingBalance + netOf(sumTransactions(before)));
}

export interface DayTotals extends BucketTotals {
  day: number;
  date: string;
  net: number;
  saldo: number;
  counts: BucketTotals;
}

export interface MonthComputation {
  key: string;
  days: DayTotals[];
  totals: BucketTotals;
  net: number;
  opening: number;
  closing: number;
  count: number;
}

export function computeMonth(
  transactions: Transaction[],
  monthDate: Date,
  opening: number,
  cards: readonly Card[] = [],
): MonthComputation {
  const key = format(monthDate, "yyyy-MM");
  const cardMap = cardMapOf(cards);
  const byDate = new Map<string, Transaction[]>();
  for (const t of transactions) {
    const iso = effectiveDate(t, cardMap);
    if (!iso.startsWith(key)) continue;
    const list = byDate.get(iso) ?? [];
    list.push(t);
    byDate.set(iso, list);
  }

  let running = opening;
  const totals = emptyBucketTotals();
  const days: DayTotals[] = monthDays(monthDate).map((d) => {
    const iso = toISODate(d);
    const items = byDate.get(iso) ?? [];
    const dayTotals = sumTransactions(items);
    const counts = emptyBucketTotals();
    for (const b of BUCKETS) {
      totals[b] += dayTotals[b];
      counts[b] = items.filter((t) => t.bucket === b).length;
    }
    const net = netOf(dayTotals);
    running = round2(running + net);
    return {
      ...dayTotals,
      day: d.getDate(),
      date: iso,
      net,
      saldo: running,
      counts,
    };
  });

  return {
    key,
    days,
    totals,
    net: netOf(totals),
    opening,
    closing: running,
    count: byDate.size,
  };
}

export function monthTransactions(
  transactions: Transaction[],
  key: string,
  bucket?: Bucket,
  cards: readonly Card[] = [],
): Transaction[] {
  const map = cardMapOf(cards);
  return transactions
    .filter(
      (t) =>
        effectiveDate(t, map).startsWith(key) &&
        (!bucket || t.bucket === bucket),
    )
    .sort(
      (a, b) =>
        effectiveDate(a, map).localeCompare(effectiveDate(b, map)) ||
        a.date.localeCompare(b.date),
    );
}

export function dayTransactions(
  transactions: Transaction[],
  iso: string,
  bucket?: Bucket,
  cards: readonly Card[] = [],
): Transaction[] {
  const map = cardMapOf(cards);
  return transactions.filter(
    (t) =>
      effectiveDate(t, map) === iso && (!bucket || t.bucket === bucket),
  );
}

export interface CardInvoice {
  key: string;
  closing: string;
  due: string;
  total: number;
  items: Transaction[];
}

function dayOfMonth(year: number, monthIndex: number, day: number): Date {
  const last = new Date(year, monthIndex + 1, 0).getDate();
  return new Date(
    year,
    monthIndex,
    Math.min(Math.max(1, Math.round(day)), last),
  );
}

export function invoiceClosingDate(card: Card, reference: Date): Date {
  return dayOfMonth(
    reference.getFullYear(),
    reference.getMonth(),
    card.closingDay,
  );
}

export function invoiceDueDate(card: Card, reference: Date): Date {
  return dayOfMonth(
    reference.getFullYear(),
    reference.getMonth() + 1,
    card.dueDay,
  );
}

export function invoiceReferenceDate(card: Card, purchaseISO: string): Date {
  const purchase = parseISO(`${purchaseISO}T00:00:00`);
  const day = purchase.getDate();
  const base = startOfMonth(purchase);
  if (day <= card.closingDay) return base;
  return startOfMonth(addMonths(purchase, 1));
}

export function cardInvoice(
  transactions: Transaction[],
  card: Card,
  reference: Date,
): CardInvoice {
  const items = transactions.filter(
    (t) =>
      t.bucket === "cartao" &&
      t.cardId === card.id &&
      invoiceReferenceDate(card, t.date).getTime() === reference.getTime(),
  );
  const total = round2(items.reduce((acc, t) => acc + t.amount, 0));
  const closing = invoiceClosingDate(card, reference);
  const due = invoiceDueDate(card, reference);
  return {
    key: format(reference, "yyyy-MM"),
    closing: toISODate(closing),
    due: toISODate(due),
    total,
    items: items.sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export function nextInvoiceReference(card: Card, today = new Date()): Date {
  const base = startOfMonth(today);
  if (today.getDate() <= card.closingDay) return base;
  return startOfMonth(addMonths(today, 1));
}

export function cardUsed(transactions: Transaction[], cardId: string): number {
  const total = round2(
    transactions
      .filter((t) => t.bucket === "cartao" && t.cardId === cardId)
      .reduce((acc, t) => acc + t.amount, 0),
  );
  const paid = 0; // future: invoices paid
  return Math.max(0, total - paid);
}

export function transactionsInRange(
  transactions: Transaction[],
  startISO: string,
  endISO: string,
  cards: readonly Card[] = [],
): Transaction[] {
  const map = cardMapOf(cards);
  return transactions.filter((t) => {
    const iso = effectiveDate(t, map);
    return iso >= startISO && iso <= endISO;
  });
}

export function monthlyTotals(
  transactions: Transaction[],
  keys: string[],
  cards: readonly Card[] = [],
): { key: string; totals: BucketTotals; net: number }[] {
  return keys.map((key) => {
    const totals = sumTransactions(
      monthTransactions(transactions, key, undefined, cards),
    );
    return { key, totals, net: netOf(totals) };
  });
}

export function isWithin(iso: string, startISO: string, endISO: string): boolean {
  const d = parseISO(`${iso}T00:00:00`);
  return (
    !isBefore(d, parseISO(`${startISO}T00:00:00`)) &&
    !isAfter(d, parseISO(`${endISO}T00:00:00`))
  );
}

export function monthEndISO(date: Date): string {
  return toISODate(endOfMonth(date));
}

export function average(values: number[]): number {
  if (!values.length) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}
