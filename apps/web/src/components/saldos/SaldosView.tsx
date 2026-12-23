"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Plus,
} from "lucide-react";
import { addMonths, startOfMonth } from "date-fns";
import { useStore } from "@/lib/store";
import { useUI } from "../ui-context";
import { useLocalSet } from "@/lib/use-local";
import { BUCKETS, Bucket, BUCKET_LABELS } from "@/lib/types";
import { BUCKET_COLORS, BUCKET_ICONS } from "@/lib/theme";
import {
  formatMonthLong,
  formatMonthShort,
  monthKey,
  monthRange,
  todayISO,
  toISODate,
} from "@/lib/date";
import { formatBRL, plural } from "@/lib/format";
import { saldoColor } from "@/lib/saldo";
import {
  balanceBefore,
  computeMonth,
  MonthComputation,
} from "@/lib/calc";
import { PageBody, PageHeader } from "../PageHeader";
import { Button, IconButton, Skeleton, cx } from "../ui";

const DAY_W = 48;
const BUCKET_W = 168;
const SALDO_W = 152;
const COLLAPSED_W = 44;

export function SaldosView() {
  const { state, ready } = useStore();
  const { openTransactionDialog } = useUI();
  const { set: checked, toggle } = useLocalSet("stash.checked-days");
  const [start, setStart] = useState(() => startOfMonth(new Date()));
  const [collapsed, setCollapsed] = useState<Set<Bucket>>(() => new Set());
  const [activeMonth, setActiveMonth] = useState(() => monthKey(new Date()));
  const [mobileColumn, setMobileColumn] = useState<Bucket>("entradas");
  const scrollRef = useRef<HTMLDivElement>(null);
  const [focusSignal, setFocusSignal] = useState(0);

  useEffect(() => {
    const handler = () => {
      const now = new Date();
      setStart(startOfMonth(now));
      setActiveMonth(monthKey(now));
      setFocusSignal((s) => s + 1);
    };
    window.addEventListener("stash:today", handler);
    return () => window.removeEventListener("stash:today", handler);
  }, []);

  useEffect(() => {
    if (!focusSignal) return;
    const t = setTimeout(() => {
      document
        .getElementById(
          `${
            typeof window !== "undefined" && window.innerWidth < 1024
              ? "mday"
              : "day"
          }-${todayISO()}`,
        )
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
    return () => clearTimeout(t);
  }, [focusSignal]);

  const months = useMemo(() => monthRange(start, 12), [start]);

  const computedExt = useMemo(() => {
    const range = [
      addMonths(months[0], -1),
      ...months,
      addMonths(months[months.length - 1], 1),
    ];
    let opening = balanceBefore(
      state.transactions,
      state.settings.openingBalance,
      toISODate(range[0]),
      state.cards,
    );
    return range.map((date) => {
      const comp = computeMonth(
        state.transactions,
        date,
        opening,
        state.cards,
      );
      opening = comp.closing;
      return { date, comp };
    });
  }, [months, state.transactions, state.settings.openingBalance, state.cards]);

  const computed = useMemo(() => computedExt.slice(1, -1), [computedExt]);

  const toggleCollapse = (b: Bucket) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(b)) next.delete(b);
      else next.add(b);
      return next;
    });

  const shiftMonth = (direction: 1 | -1) => {
    const idx = months.findIndex((m) => monthKey(m) === activeMonth);
    if (idx < 0) {
      const target = addMonths(months[0], direction);
      setActiveMonth(monthKey(target));
      setStart(startOfMonth(target));
      return;
    }
    setActiveMonth(monthKey(addMonths(months[idx], direction)));
    const next = idx + direction;
    if (next < 0 || next >= months.length) {
      setStart((s) => addMonths(s, direction));
    }
  };

  const label = `${formatMonthShort(months[0])} - ${formatMonthShort(
    months[months.length - 1],
  )}`;

  return (
    <>
      <PageHeader title="saldos">
        <div className="flex items-center gap-1">
          <IconButton
            onClick={() => setStart((s) => addMonths(s, -12))}
            aria-label="Ano anterior"
          >
            <ChevronsLeft className="h-4 w-4" />
          </IconButton>
          <IconButton
            onClick={() => setStart((s) => addMonths(s, -1))}
            aria-label="Mês anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </IconButton>
          <span className="mx-1 hidden rounded-full border border-line-soft px-3 py-1.5 text-xs font-bold whitespace-nowrap sm:inline-block">
            {label}
          </span>
          <IconButton
            onClick={() => setStart((s) => addMonths(s, 1))}
            aria-label="Próximo mês"
          >
            <ChevronRight className="h-4 w-4" />
          </IconButton>
          <IconButton
            onClick={() => setStart((s) => addMonths(s, 12))}
            aria-label="Próximo ano"
          >
            <ChevronsRight className="h-4 w-4" />
          </IconButton>
          <Button
            size="sm"
            variant="secondary"
            className="ml-1"
            onClick={() => {
              setStart(startOfMonth(new Date()));
              setActiveMonth(monthKey(new Date()));
            }}
          >
            hoje
          </Button>
        </div>
      </PageHeader>

      {!ready ? (
        <PageBody className="p-4">
          <Skeleton className="h-[70vh] w-full" />
        </PageBody>
      ) : (
        <>
          {/* Desktop spreadsheet */}
          <PageBody className="hidden lg:block" scroll={false}>
            <div ref={scrollRef} className="h-full overflow-auto">
              <div className="flex min-w-max items-start gap-6 p-5">
                {computed.map(({ date, comp }) => (
                  <MonthGrid
                    key={comp.key}
                    date={date}
                    comp={comp}
                    checked={checked}
                    collapsed={collapsed}
                    onToggleCollapse={toggleCollapse}
                    onToggleChecked={toggle}
                    onCell={(d, b) =>
                      openTransactionDialog({ date: d, bucket: b })
                    }
                  />
                ))}
              </div>
            </div>
          </PageBody>

          {/* Mobile list */}
          <PageBody className="lg:hidden">
            <MobileMonths
              months={months.map((m) => m)}
              computed={computed}
              prevComp={computedExt[0]}
              nextComp={computedExt[computedExt.length - 1]}
              activeMonth={activeMonth}
              setActiveMonth={setActiveMonth}
              checked={checked}
              onToggleChecked={toggle}
              column={mobileColumn}
              setColumn={setMobileColumn}
              onShiftMonth={shiftMonth}
            />
          </PageBody>
        </>
      )}
    </>
  );
}

function MonthGrid({
  date,
  comp,
  checked,
  collapsed,
  onToggleCollapse,
  onToggleChecked,
  onCell,
}: {
  date: Date;
  comp: MonthComputation;
  checked: Set<string>;
  collapsed: Set<Bucket>;
  onToggleCollapse: (b: Bucket) => void;
  onToggleChecked: (iso: string) => void;
  onCell: (date: string, bucket: Bucket) => void;
}) {
  const width =
    DAY_W +
    BUCKETS.reduce((acc, b) => acc + (collapsed.has(b) ? COLLAPSED_W : BUCKET_W), 0) +
    SALDO_W;
  const today = todayISO();

  return (
    <div style={{ width }} className="shrink-0">
      <div
        className="rounded-xl border border-line"
        style={{ width: width + 2 }}
      >
        <div className="sticky top-0 z-30 isolate w-full bg-panel shadow-[0_8px_14px_-10px_rgba(0,0,0,0.85)] will-change-transform">
          <div className="flex h-9 w-full items-center gap-2 border-b border-line-soft bg-panel px-3">
            <h2 className="text-sm font-bold text-ink first-letter:uppercase">
              {formatMonthLong(date)}
            </h2>
            <span className="text-[11px] text-muted">
              {comp.count} {plural(comp.count, "dia", "dias")} com lançamento
            </span>
          </div>
          <div className="flex h-[42px] w-full border-b border-line bg-panel">
          <div
            className="flex shrink-0 items-center justify-center border-r border-line-soft text-sm font-bold"
            style={{ width: DAY_W }}
          >
            dia
          </div>
          {BUCKETS.map((b) => {
            const isCollapsed = collapsed.has(b);
            const Icon = BUCKET_ICONS[b];
            return (
              <div
                key={b}
                className="flex shrink-0 items-center justify-between border-r border-line-soft px-3"
                style={{ width: isCollapsed ? COLLAPSED_W : BUCKET_W }}
              >
                <button
                  onClick={() => onToggleCollapse(b)}
                  aria-label={isCollapsed ? "Expandir coluna" : "Encolher coluna"}
                  className="text-muted hover:text-ink"
                >
                  {isCollapsed ? (
                    <ChevronRight className="h-4 w-4" />
                  ) : (
                    <ChevronLeft className="h-4 w-4" />
                  )}
                </button>
                {isCollapsed ? (
                  <Icon className="h-4 w-4" style={{ color: BUCKET_COLORS[b] }} />
                ) : (
                  <span className="flex items-center gap-2">
                    <Icon
                      className="h-4 w-4"
                      style={{ color: BUCKET_COLORS[b] }}
                    />
                    <span className="text-sm font-bold">{BUCKET_LABELS[b]}</span>
                  </span>
                )}
              </div>
            );
          })}
          <div
            className="flex shrink-0 items-center justify-center text-sm font-bold"
            style={{ width: SALDO_W }}
          >
            saldos
          </div>
          </div>
        </div>

        {comp.days.map((day) => {
          const isToday = day.date === today;
          return (
            <div
              key={day.date}
              id={`day-${day.date}`}
              className={cx(
                "flex h-10 w-full border-b border-line-soft",
                isToday && "bg-brand/[0.06]",
              )}
            >
              <button
                onClick={() => onToggleChecked(day.date)}
                aria-label={`Marcar check-in do dia ${day.day}`}
                className="relative flex shrink-0 items-center justify-center border-r border-line-soft text-sm font-medium text-muted hover:text-ink"
                style={{ width: DAY_W }}
              >
                {day.day}
                {checked.has(day.date) && (
                  <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-green-bright" />
                )}
              </button>
              {BUCKETS.map((b) => {
                const isCollapsed = collapsed.has(b);
                const value = day[b];
                const Icon = BUCKET_ICONS[b];
                return (
                  <button
                    key={b}
                    onClick={() => onCell(day.date, b)}
                    className="group relative flex shrink-0 items-center justify-end border-r border-line-soft px-3 hover:bg-raised/50"
                    style={{ width: isCollapsed ? COLLAPSED_W : BUCKET_W }}
                  >
                    {!isCollapsed && (
                      <Plus
                        className="absolute left-3 h-4 w-4 text-muted opacity-0 transition-opacity group-hover:opacity-100"
                        aria-hidden
                      />
                    )}
                    {isCollapsed ? (
                      value > 0 && (
                        <Icon
                          className="h-3.5 w-3.5"
                          style={{ color: BUCKET_COLORS[b] }}
                        />
                      )
                    ) : (
                      <span className="flex items-center gap-2">
                        {day.counts[b] > 1 && (
                          <span
                            className="rounded bg-raised-2 px-1.5 py-0.5 text-[10px] font-bold text-muted"
                            title={`${day.counts[b]} lançamentos`}
                          >
                            {day.counts[b]}×
                          </span>
                        )}
                        <span
                          className={cx(
                            "text-sm font-medium tabular-nums",
                            value > 0 ? "text-ink" : "text-dim",
                          )}
                        >
                          {formatBRL(value)}
                        </span>
                      </span>
                    )}
                  </button>
                );
              })}
              <div
                className="flex shrink-0 items-center justify-center transition-colors"
                style={{ width: SALDO_W, background: saldoColor(day.saldo) }}
              >
                <span className="text-sm font-medium tabular-nums text-white">
                  {formatBRL(day.saldo)}
                </span>
              </div>
            </div>
          );
        })}

        {Array.from({ length: Math.max(0, 31 - comp.days.length) }).map(
          (_, i) => {
            const dayNum = comp.days.length + i + 1;
            return (
              <div
                key={`pad-${comp.key}-${dayNum}`}
                className="flex h-10 w-full border-b border-line-soft"
              >
                <div
                  className="flex shrink-0 items-center justify-center border-r border-line-soft text-sm font-medium text-dim"
                  style={{ width: DAY_W }}
                >
                  {dayNum}
                </div>
                {BUCKETS.map((b) => (
                  <div
                    key={b}
                    className="flex shrink-0 items-center justify-end border-r border-line-soft px-3"
                    style={{
                      width: collapsed.has(b) ? COLLAPSED_W : BUCKET_W,
                    }}
                  >
                    <span className="text-sm text-dim">—</span>
                  </div>
                ))}
                <div
                  className="flex shrink-0 items-center justify-center bg-raised-2"
                  style={{ width: SALDO_W }}
                >
                  <span className="text-sm font-medium tabular-nums text-dim">
                    {formatBRL(comp.closing)}
                  </span>
                </div>
              </div>
            );
          },
        )}

        <div className="sticky bottom-0 z-30 flex h-[41px] w-full rounded-b-xl border-t border-ink/40 bg-panel shadow-[0_-8px_14px_-10px_rgba(0,0,0,0.85)]">
          <div
            className="shrink-0 border-r border-line-soft"
            style={{ width: DAY_W }}
          />
          {BUCKETS.map((b) => {
            const isCollapsed = collapsed.has(b);
            const Icon = BUCKET_ICONS[b];
            return (
              <div
                key={b}
                className="flex shrink-0 items-center justify-between border-r border-line-soft px-3"
                style={{ width: isCollapsed ? COLLAPSED_W : BUCKET_W }}
              >
                {!isCollapsed && (
                  <Icon
                    className="h-4 w-4"
                    style={{ color: BUCKET_COLORS[b] }}
                  />
                )}
                {isCollapsed ? (
                  <span
                    className="text-xs font-bold tabular-nums"
                    style={{ color: BUCKET_COLORS[b] }}
                  >
                    {formatBRL(comp.totals[b])}
                  </span>
                ) : (
                  <span className="text-sm font-bold tabular-nums text-ink">
                    {formatBRL(comp.totals[b])}
                  </span>
                )}
              </div>
            );
          })}
          <div
            className="flex shrink-0 items-center justify-center"
            style={{ width: SALDO_W, background: saldoColor(comp.closing) }}
          >
            <span className="text-sm font-bold tabular-nums text-white">
              {formatBRL(comp.closing)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function BucketPill({ bucket, open }: { bucket: Bucket; open?: boolean }) {
  const Icon = BUCKET_ICONS[bucket];
  const color = BUCKET_COLORS[bucket];
  return (
    <>
      <span
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[#0b0d10]"
        style={{ background: color }}
      >
        <Icon className="h-3.5 w-3.5" />
      </span>
      <span>{BUCKET_LABELS[bucket]}</span>
      <ChevronDown
        className={cx(
          "h-4 w-4 shrink-0 text-muted transition-transform",
          open && "rotate-180",
        )}
      />
    </>
  );
}

function BucketSelect({
  value,
  onChange,
}: {
  value: Bucket;
  onChange: (b: Bucket) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex h-9 items-center gap-2 rounded-full border border-line bg-raised pr-2.5 pl-2 text-sm font-bold text-ink transition-colors hover:bg-raised-2"
      >
        <BucketPill bucket={value} open={open} />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Categoria"
          className="absolute top-full left-0 z-30 mt-2 w-48 rounded-xl border border-line bg-panel p-1.5 shadow-xl"
        >
          {BUCKETS.map((b) => {
            const OptionIcon = BUCKET_ICONS[b];
            const optionColor = BUCKET_COLORS[b];
            const active = b === value;
            return (
              <button
                key={b}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  onChange(b);
                  setOpen(false);
                }}
                className={cx(
                  "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm font-semibold",
                  active
                    ? "bg-brand/15 text-ink"
                    : "text-muted hover:bg-raised hover:text-ink",
                )}
              >
                <span
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[#0b0d10]"
                  style={{ background: optionColor }}
                >
                  <OptionIcon className="h-3.5 w-3.5" />
                </span>
                {BUCKET_LABELS[b]}
                {active && <Check className="ml-auto h-4 w-4 text-brand" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MobileGridHeader({
  column,
  onColumnChange,
}: {
  column: Bucket;
  onColumnChange?: (bucket: Bucket) => void;
}) {
  return (
    <div className="flex items-stretch border-b border-line-soft">
      <div className="flex w-12 shrink-0 items-center justify-center text-[11px] font-bold tracking-wide text-muted uppercase">
        dia
      </div>
      <div className="flex min-w-0 flex-1 items-center px-3 py-2">
        {onColumnChange ? (
          <BucketSelect value={column} onChange={onColumnChange} />
        ) : (
          <div className="flex h-9 items-center gap-2 rounded-full border border-line bg-raised pr-2.5 pl-2 text-sm font-bold text-ink">
            <BucketPill bucket={column} />
          </div>
        )}
      </div>
      <div className="flex w-[42%] shrink-0 items-center justify-end px-3 text-[11px] font-bold tracking-wide text-muted uppercase">
        saldos
      </div>
    </div>
  );
}

function MobileRows({
  data,
  column,
  checked,
  onToggleChecked,
  onOpen,
}: {
  data: { date: Date; comp: MonthComputation };
  column: Bucket;
  checked: Set<string>;
  onToggleChecked: (iso: string) => void;
  onOpen: (prefill: { date: string; bucket: Bucket }) => void;
}) {
  const today = todayISO();
  const color = BUCKET_COLORS[column];
  const Icon = BUCKET_ICONS[column];
  return (
    <>
      {data.comp.days.map((day) => {
        const isToday = day.date === today;
        const value = day[column];
        const hasValue = value !== 0;
        const saldoBg = saldoColor(day.saldo);
        return (
          <div
            key={day.date}
            id={`mday-${day.date}`}
            className={cx(
              "flex min-h-12 border-b border-line-soft",
              isToday && "bg-brand/[0.06]",
            )}
          >
            <button
              onClick={() => onToggleChecked(day.date)}
              aria-label={`Marcar check-in do dia ${day.day}`}
              className={cx(
                "relative flex w-12 shrink-0 items-center justify-center border-r border-line-soft text-sm font-medium",
                isToday ? "text-brand" : "text-muted",
              )}
            >
              {day.day}
              {checked.has(day.date) && (
                <span className="absolute top-2 right-2 h-1.5 w-1.5 rounded-full bg-green-bright" />
              )}
            </button>
            <button
              onClick={() => onOpen({ date: day.date, bucket: column })}
              className="flex min-w-0 flex-1 items-center justify-between gap-2 px-3 py-2 text-right"
            >
              <span
                className={cx(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
                  hasValue ? "text-[#0b0d10]" : "bg-raised-2 text-dim",
                )}
                style={hasValue ? { background: color } : undefined}
              >
                <Icon className="h-3.5 w-3.5" />
              </span>
              <span className="flex min-w-0 items-center gap-1.5">
                {day.counts[column] > 1 && (
                  <span className="rounded bg-raised-2 px-1.5 py-0.5 text-[10px] font-bold text-muted">
                    {day.counts[column]}×
                  </span>
                )}
                <span
                  className={cx(
                    "truncate text-sm font-semibold tabular-nums",
                    hasValue ? "text-ink" : "text-dim",
                  )}
                >
                  {formatBRL(value)}
                </span>
              </span>
            </button>
            <div
              className="flex w-[42%] shrink-0 items-center justify-end px-3 text-sm font-bold tabular-nums text-white"
              style={{ background: saldoBg }}
            >
              {formatBRL(day.saldo)}
            </div>
          </div>
        );
      })}
    </>
  );
}

function MobileMonths({
  months,
  computed,
  prevComp,
  nextComp,
  activeMonth,
  setActiveMonth,
  checked,
  onToggleChecked,
  column,
  setColumn,
  onShiftMonth,
}: {
  months: Date[];
  computed: { date: Date; comp: MonthComputation }[];
  prevComp: { date: Date; comp: MonthComputation };
  nextComp: { date: Date; comp: MonthComputation };
  activeMonth: string;
  setActiveMonth: (key: string) => void;
  checked: Set<string>;
  onToggleChecked: (iso: string) => void;
  column: Bucket;
  setColumn: (c: Bucket) => void;
  onShiftMonth: (direction: 1 | -1) => void;
}) {
  const { openTransactionDialog } = useUI();
  const foundIdx = computed.findIndex((c) => c.comp.key === activeMonth);
  const idx = foundIdx >= 0 ? foundIdx : 0;
  const active = computed[idx] ?? computed[0];
  const prevMonth = idx > 0 ? computed[idx - 1] : prevComp;
  const nextMonth = idx + 1 < computed.length ? computed[idx + 1] : nextComp;
  const pillsRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{
    x: number;
    y: number;
    pointerId: number;
    width: number;
    axis: "x" | "y" | null;
  } | null>(null);
  const suppressClick = useRef(false);
  const timers = useRef<number[]>([]);
  const [offset, setOffset] = useState(0);
  const [animate, setAnimate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [neighborSide, setNeighborSide] = useState<"prev" | "next" | null>(
    null,
  );

  useEffect(() => {
    return () => {
      for (const id of timers.current) window.clearTimeout(id);
      timers.current = [];
    };
  }, []);

  function after(ms: number, fn: () => void) {
    const id = window.setTimeout(fn, ms);
    timers.current.push(id);
  }

  useEffect(() => {
    const container = pillsRef.current;
    const el = container?.querySelector<HTMLElement>("[data-active='true']");
    if (!container || !el) return;
    const box = container.getBoundingClientRect();
    const pill = el.getBoundingClientRect();
    const delta =
      pill.left + pill.width / 2 - (box.left + box.width / 2);
    container.scrollTo({
      left: container.scrollLeft + delta,
      behavior: "smooth",
    });
  }, [activeMonth, months]);

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (busy) return;
    if (!event.isPrimary || event.button !== 0) return;
    if ((event.target as Element).closest('[role="listbox"]')) {
      dragStart.current = null;
      return;
    }
    suppressClick.current = false;
    setAnimate(false);
    setOffset(0);
    setNeighborSide(null);
    dragStart.current = {
      x: event.clientX,
      y: event.clientY,
      pointerId: event.pointerId,
      width: event.currentTarget.clientWidth,
      axis: null,
    };
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const start = dragStart.current;
    if (!start || start.pointerId !== event.pointerId || busy) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!start.axis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      start.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    }
    if (start.axis !== "x") return;
    setOffset(dx);
    setNeighborSide(dx === 0 ? null : dx < 0 ? "next" : "prev");
  }

  function snapBack(side: "prev" | "next" | null) {
    setAnimate(true);
    setOffset(0);
    if (side) {
      after(220, () => setNeighborSide((s) => (s === side ? null : s)));
    }
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const start = dragStart.current;
    dragStart.current = null;
    if (!start || start.pointerId !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const width = start.width || event.currentTarget.clientWidth || 320;

    if (
      start.axis !== "x" ||
      Math.abs(dx) < 50 ||
      Math.abs(dx) < Math.abs(dy) * 1.5
    ) {
      if (start.axis === "x") {
        suppressClick.current = true;
      }
      snapBack(neighborSide);
      return;
    }

    suppressClick.current = true;
    setBusy(true);
    const direction: 1 | -1 = dx < 0 ? 1 : -1;
    setNeighborSide(direction === 1 ? "next" : "prev");
    setAnimate(true);
    setOffset(direction === 1 ? -width : width);
    after(220, () => {
      onShiftMonth(direction);
      setAnimate(false);
      setOffset(0);
      setNeighborSide(null);
      setBusy(false);
    });
  }

  function handlePointerCancel() {
    dragStart.current = null;
    snapBack(neighborSide);
  }

  function handleClickCapture(event: ReactMouseEvent<HTMLDivElement>) {
    if (!busy && !suppressClick.current) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  const neighbor =
    neighborSide === "next"
      ? nextMonth
      : neighborSide === "prev"
        ? prevMonth
        : null;
  const neighborTransform = `translateX(calc(${
    neighborSide === "next" ? "100%" : "-100%"
  } ${offset < 0 ? "-" : "+"} ${Math.abs(offset)}px))`;

  return (
    <div className="flex flex-col">
      <div
        ref={pillsRef}
        className="no-scrollbar flex gap-2 overflow-x-auto px-3 py-3"
      >
        {months.map((m) => {
          const key = monthKey(m);
          const isActive = key === activeMonth;
          return (
            <button
              key={key}
              data-active={isActive ? "true" : undefined}
              onClick={() => setActiveMonth(key)}
              className={cx(
                "shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold whitespace-nowrap",
                isActive
                  ? "border-brand/50 bg-brand/15 text-brand"
                  : "border-line text-muted",
              )}
            >
              {formatMonthShort(m)}
            </button>
          );
        })}
      </div>

      <div className="border-t border-line">
        <div className="overflow-x-clip">
          <div
            className="relative select-none"
            style={{ touchAction: "pan-y" }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            onClickCapture={handleClickCapture}
          >
            <div
              style={{
                transform: `translateX(${offset}px)`,
                transition: animate
                  ? "transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1)"
                  : "none",
                willChange: "transform",
              }}
            >
              <MobileGridHeader column={column} onColumnChange={setColumn} />
              <MobileRows
                data={active}
                column={column}
                checked={checked}
                onToggleChecked={onToggleChecked}
                onOpen={openTransactionDialog}
              />
            </div>

            {neighbor && (
              <div
                aria-hidden="true"
                inert={true}
                className="pointer-events-none absolute top-0 left-0 w-full"
                style={{
                  transform: neighborTransform,
                  transition: animate
                    ? "transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1)"
                    : "none",
                  willChange: "transform",
                }}
              >
                <MobileGridHeader column={column} />
                <MobileRows
                  data={neighbor}
                  column={column}
                  checked={checked}
                  onToggleChecked={onToggleChecked}
                  onOpen={openTransactionDialog}
                />
              </div>
            )}
          </div>
        </div>
        <div className="sticky bottom-0 z-10 flex items-center justify-between gap-3 border-t border-line-soft bg-panel px-3 py-3">
          <span className="text-xs font-bold text-muted">
            {`total de ${BUCKET_LABELS[column]}`}
          </span>
          <span className="text-sm font-bold tabular-nums">
            {formatBRL(active.comp.totals[column])}
          </span>
        </div>
      </div>
    </div>
  );
}
