"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleXmark,
  Clock,
  ExternalLink,
  EyeOff,
  MapPin,
  Phone,
  RotateCcw,
  Search,
  Sparkles,
  StatusGlyph,
} from "./fa-icons";
import { parseUsdAmount } from "@/lib/north-live/insights-engine";
import {
  STATUS_META,
  computeCleaningStatus,
  getGoneReason,
  isBookingVisible,
  matchPayment,
} from "@/lib/north-live/schedule-engine";
import {
  addDays,
  dayNumber,
  etParts,
  formatDuration,
  formatTime,
  parseDayKey,
  relativeWhen,
  shortDate,
  weekdayShort,
} from "@/lib/north-live/time";
import type {
  AlertItem,
  BookingConfirmation,
  CleaningStatus,
  ManualPaymentEntry,
  PaymentMethodOption,
  ScheduledBooking,
  StatusEvent,
} from "@/lib/north-live/types";
import {
  EmptyCard,
  GlassHero,
  HeroStat,
  ScreenTitle,
  SolidChip,
} from "./MobileUI";

interface AgendaViewProps {
  role?: "admin" | "team";
  selectedDay: string;
  bookingsByKey: Record<string, ScheduledBooking>;
  events: StatusEvent[];
  alerts: AlertItem[];
  teams: Record<string, string>;
  paidManual: Record<string, ManualPaymentEntry>;
  hiddenBookings: Record<string, 1 | -1>;
  confirmations: Record<string, BookingConfirmation>;
  gmailConnected: boolean;
  nowMs: number;
  onSaveManualPay: (key: string, entry: ManualPaymentEntry | null) => Promise<void>;
  onToggleHide: (key: string, hide: boolean) => Promise<void>;
  onSetConfirmation: (
    key: string,
    status: "pending" | "confirmed" | "cancelled",
  ) => Promise<void>;
  focusedKey?: string | null;
  onSelectDay?: (dayKey: string) => void;
}

const CONFIRMATION_OPTIONS = [
  {
    id: "confirmed",
    label: "Confirmar serviço",
    activeLabel: "Serviço confirmado",
    Icon: CircleCheck,
    active: "border-[#1f9d5a] bg-[#1f9d5a] text-white",
  },
  {
    id: "cancelled",
    label: "Cancelar",
    activeLabel: "Serviço cancelado",
    Icon: CircleXmark,
    active: "border-[#d93636] bg-[#d93636] text-white",
  },
] as const;

const PAYMENT_METHODS: PaymentMethodOption[] = [
  "Zelle",
  "Venmo",
  "Square",
  "Dinheiro",
  "Cheque",
  "Cartão",
];

const MONTHS_PT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

/** "8:00am" -> "08:00 AM", matching the approved screens. */
function clockLabel(min: number | null | undefined): string {
  const raw = formatTime(min);
  const m = /^(\d{1,2}):(\d{2})(am|pm)$/.exec(raw);
  if (!m) return raw;
  return `${m[1].padStart(2, "0")}:${m[2]} ${m[3].toUpperCase()}`;
}

export function AgendaView({
  role = "admin",
  selectedDay,
  bookingsByKey,
  events,
  alerts,
  teams,
  paidManual,
  hiddenBookings,
  confirmations,
  gmailConnected,
  nowMs,
  onSaveManualPay,
  onToggleHide,
  onSetConfirmation,
  focusedKey,
  onSelectDay,
}: AgendaViewProps) {
  const isAdmin = role === "admin";
  const [filterStatus, setFilterStatus] = useState<"all" | CleaningStatus>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [payDrafts, setPayDrafts] = useState<
    Record<string, { amount: string; method: string }>
  >({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const daySwipeStartRef = React.useRef(0);
  const [editKey, setEditKey] = useState<string | null>(null);

  const today = etParts(nowMs);
  const isToday = selectedDay === today.key;
  const dayParts = parseDayKey(selectedDay);
  const dayTitle = `${isToday ? "Hoje" : weekdayShort(dayParts).replace(/^./, (c) => c.toUpperCase())} · ${String(dayParts.d).padStart(2, "0")} ${MONTHS_PT[dayParts.m - 1]}`;

  const { visibleRows, goneRows, statusCounts } = useMemo(() => {
    const dayItems = Object.values(bookingsByKey).filter(
      (b) => b.day === selectedDay,
    );
    const vis = dayItems
      .filter((b) => isBookingVisible(b, hiddenBookings, nowMs))
      .sort(
        (a, b) =>
          (a.st ?? 9999) - (b.st ?? 9999) ||
          String(a.cu).localeCompare(String(b.cu)),
      )
      .map((o) => ({
        o,
        s: computeCleaningStatus(o, events, today, nowMs),
      }));

    const gone = dayItems
      .filter((b) => !isBookingVisible(b, hiddenBookings, nowMs))
      .sort((a, b) => (a.st ?? 9999) - (b.st ?? 9999));

    const counts: Record<CleaningStatus, number> = {
      sched: 0,
      warn: 0,
      otw: 0,
      clean: 0,
      done: 0,
      late: 0,
      nodata: 0,
    };
    for (const row of vis) {
      counts[row.s.st]++;
    }

    return { visibleRows: vis, goneRows: gone, statusCounts: counts };
  }, [bookingsByKey, events, hiddenBookings, nowMs, selectedDay, today]);

  const expectedRevenue = useMemo(
    () => visibleRows.reduce((sum, { o }) => sum + parseUsdAmount(o.to), 0),
    [visibleRows],
  );

  const activeCount = useMemo(
    () => visibleRows.filter(({ s }) => s.st !== "done").length,
    [visibleRows],
  );

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleRows.filter(({ o, s }) => {
      if (filterStatus !== "all" && s.st !== filterStatus) return false;
      if (!q) return true;
      const haystack = [
        o.cu,
        ...(o.pr || []),
        ...s.ps.map((p) => p.w),
        ...s.ps.map((p) => teams[p.w] || ""),
        o.id,
        o.ad || "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [visibleRows, filterStatus, searchQuery, teams]);

  const chips: Array<{
    key: "all" | CleaningStatus;
    label: string;
    count: number;
  }> = [
    { key: "all", label: "Todas", count: visibleRows.length },
    { key: "clean", label: "Limpando", count: statusCounts.clean },
    { key: "otw", label: "A caminho", count: statusCounts.otw },
    { key: "warn", label: "Sem OTW", count: statusCounts.warn },
    { key: "late", label: "Atrasadas", count: statusCounts.late },
    { key: "done", label: "Finalizadas", count: statusCounts.done },
    { key: "sched", label: "Agendadas", count: statusCounts.sched },
  ];

  const fmtTs = (ts?: number) => (ts ? formatTime(etParts(ts).min) : "–");

  const minDay = addDays(today, -7).key;
  const maxDay = addDays(today, 60).key;
  const canPrevDay = dayNumber(selectedDay) > dayNumber(minDay);
  const canNextDay = dayNumber(selectedDay) < dayNumber(maxDay);
  function shiftDay(delta: number) {
    if (!onSelectDay) return;
    const next = addDays(parseDayKey(selectedDay), delta).key;
    if (dayNumber(next) < dayNumber(minDay) || dayNumber(next) > dayNumber(maxDay)) return;
    onSelectDay(next);
  }

  const resolvedFocus = useMemo(() => {
    if (!focusedKey) return null;
    if (bookingsByKey[focusedKey]) return focusedKey;
    const byId = Object.values(bookingsByKey).find((o) => o.id === focusedKey);
    return byId?.k ?? null;
  }, [bookingsByKey, focusedKey]);

  useEffect(() => {
    if (!resolvedFocus) return;
    setExpandedKey(resolvedFocus);
    const t = window.setTimeout(() => {
      document
        .querySelectorAll<HTMLElement>("[data-booking-key]")
        .forEach((el) => {
          if (el.dataset.bookingKey === resolvedFocus) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        });
    }, 450);
    return () => window.clearTimeout(t);
  }, [resolvedFocus, selectedDay]);

  return (
    <div className="flex flex-col gap-4">
      {onSelectDay ? (
        <div
          data-no-tab-swipe="agenda-days"
          className="flex items-center justify-between gap-2 touch-pan-y"
          onTouchStart={(e) => {
            daySwipeStartRef.current = e.touches[0]?.clientX ?? 0;
          }}
          onTouchEnd={(e) => {
            const start = daySwipeStartRef.current;
            const end = e.changedTouches[0]?.clientX ?? start;
            daySwipeStartRef.current = 0;
            if (end - start <= -56) shiftDay(1);
            else if (end - start >= 56) shiftDay(-1);
          }}
        >
          <h1 className="nl-display text-[var(--nl-ink)] min-w-0 truncate">Agenda</h1>
          <div
            className="flex items-center gap-1 flex-none rounded-full border border-[var(--nl-outline)]/50 bg-[var(--nl-surface-muted)]/70 p-1"
            role="group"
            aria-label="Trocar de dia"
          >
            <button
              type="button"
              disabled={!canPrevDay}
              onClick={() => shiftDay(-1)}
              aria-label="Dia anterior"
              className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--nl-soft)] nl-press disabled:opacity-35"
            >
              <ChevronLeft className="w-5 h-5" aria-hidden="true" />
            </button>
            <span className="nl-label-lg text-[var(--nl-ink)] tabular-nums whitespace-nowrap min-w-[92px] text-center">
              {dayTitle}
            </span>
            <button
              type="button"
              disabled={!canNextDay}
              onClick={() => shiftDay(1)}
              aria-label="Próximo dia"
              className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--nl-soft)] nl-press disabled:opacity-35"
            >
              <ChevronRight className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : (
        <ScreenTitle title="Agenda" meta={dayTitle} />
      )}

      {/* Glanceable hero summary */}
      <GlassHero>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="nl-label uppercase tracking-wider text-[var(--nl-soft)]">
              Receita prevista {isToday ? "hoje" : "no dia"}
            </p>
            <p className="nl-display tabular-nums mt-1 text-[var(--nl-ink)]">
              {expectedRevenue.toLocaleString("en-US", {
                style: "currency",
                currency: "USD",
              })}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--nl-fill)]/20 border border-[var(--nl-primary)]/40 text-[var(--nl-bright)] nl-label tabular-nums">
            {activeCount} ativas
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--nl-border)]/60">
          <HeroStat label="Limpando" value={statusCounts.clean} tone="primary" />
          <HeroStat label="A caminho" value={statusCounts.otw} />
          <HeroStat label="Agendadas" value={statusCounts.sched} />
        </div>
      </GlassHero>

      {/* Search pill */}
      <label className="w-full block">
        <span className="sr-only">Buscar na agenda</span>
        <div className="relative flex items-center">
          <Search
            className="w-[18px] h-[18px] text-[var(--nl-soft)] absolute left-3.5 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar cliente, cleaner ou #booking"
            className="nl-input rounded-full min-h-[44px] pl-10 pr-4 text-base"
          />
        </div>
      </label>

      {/* Status filters */}
      <div className="nl-chip-row" role="group" aria-label="Filtrar por status">
        {chips
          .filter((c) => c.key === "all" || c.count > 0 || filterStatus === c.key)
          .map((chip) => (
            <button
              key={chip.key}
              type="button"
              aria-pressed={filterStatus === chip.key}
              onClick={() =>
                setFilterStatus(
                  filterStatus === chip.key && chip.key !== "all"
                    ? "all"
                    : chip.key,
                )
              }
              className="nl-chip"
            >
              {chip.label} ({chip.count})
            </button>
          ))}
      </div>

      {/* Cleaning cards */}
      <div key={selectedDay} className="nl-screen-enter flex flex-col gap-3">
        {!visibleRows.length ? (
          <EmptyCard>
            {gmailConnected
              ? "Nenhuma limpeza confirmada para este dia."
              : isAdmin
                ? "Conecte o Gmail para carregar as limpezas ao vivo."
                : "Nenhuma limpeza carregada no momento. Aguarde a sincronização do administrador."}
          </EmptyCard>
        ) : !filteredRows.length ? (
          <EmptyCard>Nenhuma limpeza corresponde ao filtro ou busca.</EmptyCard>
        ) : (
          filteredRows.map(({ o, s }) => {
            const meta = STATUS_META[s.st];
            const isExpanded = expandedKey === o.k;
            const names = s.ps.length > 0 ? s.ps.map((p) => p.w) : o.pr || [];
            const whoText =
              names.length > 0
                ? names.map((n) => (teams[n] ? `${n} · ${teams[n]}` : n)).join(", ")
                : o.unas
                  ? "Sem profissional"
                  : "—";

            const subText =
              s.st === "late" && o.st != null
                ? `+${today.min - o.st} min`
                : s.st === "clean" || s.st === "done"
                  ? `${formatDuration(s.work)} na casa`
                  : s.st === "warn" && s.noOtw
                    ? `aviso às ${fmtTs(s.noOtw)}`
                    : "";

            const pay = matchPayment(o, alerts, paidManual);
            const paySummary = pay
              ? pay.p.map((p) => `${p.amt} por ${p.d}`).join(" + ") +
                (pay.ok ? "" : ` · pago por ${pay.p[0].cu}, confira`)
              : "";

            const manualEntry = paidManual[o.k];
            const draft = payDrafts[o.k] ?? {
              amount: manualEntry?.a || "",
              method: manualEntry?.v || "Zelle",
            };

            return (
              <article
                key={o.k}
                data-booking-key={o.k}
                className={`nl-glass-card overflow-hidden ${
                  resolvedFocus === o.k
                    ? "ring-2 ring-[var(--nl-primary)] ring-offset-2 ring-offset-transparent"
                    : ""
                }`}
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => setExpandedKey(isExpanded ? null : o.k)}
                  className="w-full text-left p-4 pb-3 nl-press"
                >
                  <header className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex flex-col gap-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="nl-mono text-[var(--nl-soft)] tabular-nums">
                          {clockLabel(o.st)}
                        </span>
                        <SolidChip hex={meta.hex}>
                          <StatusGlyph status={s.st} className="w-3 h-3" />
                          {meta.label}
                        </SolidChip>
                        {subText ? (
                          <span className="text-[10px] text-[var(--nl-muted)] tabular-nums">
                            {subText}
                          </span>
                        ) : null}
                      </div>
                      <h2 className="nl-title text-[var(--nl-ink)] break-words">
                        {o.cu || `Booking #${o.id}`}
                      </h2>
                    </div>
                    {o.to ? (
                      <span className="nl-headline text-[var(--nl-bright)] tabular-nums whitespace-nowrap">
                        {o.to}
                      </span>
                    ) : null}
                  </header>

                  <div className="flex flex-col gap-1 mt-2.5">
                    {o.ad ? (
                      <p className="nl-body-sm text-[var(--nl-muted)] break-words">
                        {o.ad}
                      </p>
                    ) : null}
                    <p className="nl-body-sm text-[var(--nl-ink)] break-words">
                      {whoText}
                      {o.sv ? ` · ${o.sv}` : ""}
                      {o.fq ? ` · ${o.fq}` : ""}
                    </p>
                    {o.rec || o.src === "projected" || o.src === "post" ? (
                      <span className="inline-flex w-fit items-center gap-1 px-1.5 py-0.5 rounded-md bg-[var(--nl-fill)]/15 text-[var(--nl-bright)] text-[11px] font-semibold">
                        <Sparkles className="w-3 h-3 flex-none" aria-hidden="true" />
                        {o.src === "post"
                          ? "adiada"
                          : o.src === "projected"
                            ? o.fq || "recorrente"
                            : "recorrente fixa"}
                      </span>
                    ) : null}
                  </div>
                </button>

                <footer className="px-4 pb-4 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--nl-border)]/60">
                    <span className="nl-label text-[var(--nl-muted)] truncate">
                      {o.id ? `#${o.id}` : "Recorrente"}
                      {o.pm ? ` · ${o.pm}` : ""}
                    </span>
                    {pay ? (
                      <span className="nl-label text-[var(--nl-success-text)] whitespace-nowrap">
                        Pago
                      </span>
                    ) : null}
                  </div>

                  {(() => {
                    const current = confirmations[o.k]?.status ?? null;
                    const editing = editKey === o.k;

                    if (current && !editing) {
                      const opt =
                        CONFIRMATION_OPTIONS.find((op) => op.id === current) ??
                        CONFIRMATION_OPTIONS[0];
                      return (
                        <button
                          type="button"
                          aria-pressed="true"
                          aria-label={`${opt.activeLabel}. Toque para alterar.`}
                          onClick={() => setEditKey(o.k)}
                          className={`w-full min-h-[44px] rounded-full border nl-label inline-flex items-center justify-center ${
                            opt.active
                          } ${
                            opt.id === "confirmed"
                              ? "nl-confirm-expand-left"
                              : "nl-confirm-expand-right"
                          }`}
                        >
                          <span className="nl-confirm-label inline-flex items-center gap-1.5">
                            <opt.Icon className="w-3.5 h-3.5" aria-hidden="true" />
                            {opt.activeLabel}
                          </span>
                        </button>
                      );
                    }

                    return (
                      <div
                        role="group"
                        aria-label="Confirmação da reserva"
                        className="grid grid-cols-2 gap-2 nl-drawer-open"
                      >
                        {CONFIRMATION_OPTIONS.map((opt) => {
                          const active = current === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                setEditKey(null);
                                void onSetConfirmation(o.k, opt.id);
                              }}
                              className={`min-h-[40px] rounded-full border nl-label nl-press inline-flex items-center justify-center gap-1.5 transition-colors duration-200 ${
                                active
                                  ? opt.active
                                  : "border-[var(--nl-primary)]/35 bg-[var(--nl-fill)]/10 text-[var(--nl-soft)]"
                              }`}
                            >
                              <opt.Icon className="w-3.5 h-3.5" aria-hidden="true" />
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}
                </footer>

                {/* Expanded detail drawer */}
                {isExpanded ? (
                  <div className="nl-drawer-open bg-[var(--nl-low)] border-t border-[var(--nl-border)] p-4 space-y-3.5 text-[13.5px]">
                    <div className="grid grid-cols-1 gap-3">
                      <div>
                        <h3 className="nl-label uppercase tracking-wider text-[var(--nl-muted)] mb-1">
                          Limpeza
                        </h3>
                        <p className="font-semibold tabular-nums">
                          {clockLabel(o.st)}
                          {o.en ? ` – ${clockLabel(o.en)}` : ""}
                          {o.id ? ` · #${o.id}` : ""}
                        </p>
                        {o.sv || o.fq ? (
                          <p className="text-[var(--nl-muted)]">
                            {[o.sv, o.fq].filter(Boolean).join(" · ")}
                          </p>
                        ) : null}
                        {o.to || o.pm ? (
                          <p className="font-medium mt-0.5">
                            {[o.to, o.pm].filter(Boolean).join(" · ")}
                          </p>
                        ) : null}
                        {s.noOtw ? (
                          <p className="text-[var(--nl-danger-text)] font-medium mt-1">
                            Booking Koala avisou às {fmtTs(s.noOtw)}: ninguém marcou On the way.
                          </p>
                        ) : null}
                        {s.noIn ? (
                          <p className="text-[var(--nl-danger-text)] font-medium mt-0.5">
                            Booking Koala avisou às {fmtTs(s.noIn)}: ninguém fez clock in.
                          </p>
                        ) : null}
                      </div>

                      <div>
                        <h3 className="nl-label uppercase tracking-wider text-[var(--nl-muted)] mb-1">
                          Cleaners
                        </h3>
                        {s.ps.length > 0 ? (
                          <div className="space-y-1">
                            {s.ps.map((p, idx) => (
                              <p key={`${p.w}-${idx}`} className="tabular-nums">
                                <b>{p.w}</b>
                                {teams[p.w] ? ` · ${teams[p.w]}` : ""}: On the way{" "}
                                {fmtTs(p.otw)} · chegou {fmtTs(p.in)} · saiu {fmtTs(p.out)} ·{" "}
                                {p.in
                                  ? formatDuration(((p.out || nowMs) - p.in) / 60_000) +
                                    (p.out ? "" : " até agora")
                                  : "–"}
                              </p>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[var(--nl-muted)]">
                            Ninguém marcou On the way ou clock in ainda.
                          </p>
                        )}
                      </div>

                      <div className="space-y-2">
                        <h3 className="nl-label uppercase tracking-wider text-[var(--nl-muted)]">
                          Cliente & Pagamento
                        </h3>
                        {pay ? (
                          <p className="text-[var(--nl-success-text)] font-semibold">
                            Pagou{" "}
                            {pay.p
                              .map(
                                (p) =>
                                  `${p.amt} por ${p.d}${
                                    p.man
                                      ? " (marcado)"
                                      : ` · ${p.cu}, ${relativeWhen(p.t, nowMs)}`
                                  }`,
                              )
                              .join(", ")}
                            {pay.ok ? "" : " · nome parecido, confira"}
                          </p>
                        ) : (
                          <p className="text-[var(--nl-warn-text)] font-medium">
                            Sem pagamento registrado
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="Valor $"
                            value={draft.amount}
                            onChange={(e) =>
                              setPayDrafts((prev) => ({
                                ...prev,
                                [o.k]: { ...draft, amount: e.target.value },
                              }))
                            }
                            className="nl-input w-28 min-h-[44px] px-3 text-base tabular-nums"
                          />
                          <select
                            value={draft.method}
                            onChange={(e) =>
                              setPayDrafts((prev) => ({
                                ...prev,
                                [o.k]: { ...draft, method: e.target.value },
                              }))
                            }
                            className="nl-input min-h-[44px] px-2.5 text-base w-auto"
                          >
                            {PAYMENT_METHODS.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={busyKey === o.k}
                            onClick={async () => {
                              const cleaned = draft.amount.replace(/[^0-9.]/g, "");
                              const numeric = Number(cleaned);
                              if (!cleaned || !Number.isFinite(numeric) || numeric <= 0) return;
                              setBusyKey(o.k);
                              try {
                                await onSaveManualPay(o.k, {
                                  a: numeric.toFixed(2),
                                  v: draft.method,
                                  t: Date.now(),
                                });
                              } finally {
                                setBusyKey(null);
                              }
                            }}
                            className="nl-btn-primary min-h-[44px] px-3.5 text-sm disabled:opacity-50"
                          >
                            Marcar pago
                          </button>
                          {manualEntry ? (
                            <button
                              type="button"
                              disabled={busyKey === o.k}
                              onClick={async () => {
                                setBusyKey(o.k);
                                try {
                                  await onSaveManualPay(o.k, null);
                                } finally {
                                  setBusyKey(null);
                                }
                              }}
                              className="min-h-[44px] px-3 rounded-full border border-[var(--nl-border)] bg-[var(--nl-surface)] text-sm font-medium"
                            >
                              Desfazer
                            </button>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap gap-2 pt-2">
                          {o.ph ? (
                            <a
                              href={`tel:${o.ph.replace(/[^+\d]/g, "")}`}
                              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-full border border-[var(--nl-border)] bg-[var(--nl-surface)] text-sm font-medium"
                            >
                              <Phone className="w-4 h-4 text-[var(--nl-bright)]" aria-hidden="true" />
                              {o.ph}
                            </a>
                          ) : null}
                          {o.ad ? (
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.ad)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-full border border-[var(--nl-border)] bg-[var(--nl-surface)] text-sm font-medium"
                            >
                              <MapPin className="w-4 h-4 text-[var(--nl-bright)]" aria-hidden="true" />
                              <span className="truncate max-w-[230px]">{o.ad}</span>
                            </a>
                          ) : null}
                        </div>

                        {isAdmin ? (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {o.id ? (
                              <a
                                href={`https://northcleaning.bookingkoala.com/admin/booking/reschedule/1/1/${encodeURIComponent(o.id)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-full border border-[var(--nl-border)] bg-[var(--nl-surface)] text-sm font-semibold text-[var(--nl-bright)]"
                              >
                                <ExternalLink className="w-4 h-4" aria-hidden="true" />
                                Abrir no Booking Koala
                              </a>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs text-[var(--nl-muted)] py-2">
                                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                                Recorrente fixa: entra completa quando chegar o lembrete da véspera.
                              </span>
                            )}

                            <button
                              type="button"
                              disabled={busyKey === o.k}
                              onClick={async () => {
                                setBusyKey(o.k);
                                try {
                                  await onToggleHide(o.k, true);
                                  setExpandedKey(null);
                                } finally {
                                  setBusyKey(null);
                                }
                              }}
                              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-full border border-[var(--nl-border)] bg-[var(--nl-surface)] text-sm font-medium text-[var(--nl-danger-text)] nl-press"
                            >
                              <EyeOff className="w-4 h-4" aria-hidden="true" />
                              Tirar da agenda
                            </button>
                          </div>
                        ) : !o.id ? (
                          <p className="inline-flex items-center gap-1.5 text-xs text-[var(--nl-muted)] pt-1">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            Recorrente fixa da semana.
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ) : null}
              </article>
            );
          })
        )}
      </div>

      {/* Removed / unconfirmed cleanings */}
      {goneRows.length > 0 ? (
        <details className="nl-card p-4 text-sm text-[var(--nl-muted)]">
          <summary className="cursor-pointer font-semibold flex items-center justify-between list-none min-h-[36px]">
            <span>Saíram da agenda deste dia ({goneRows.length})</span>
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          </summary>
          <ul className="mt-2.5 space-y-2 border-t border-[var(--nl-border)] pt-2.5">
            {goneRows.map((o) => {
              const canRestore = hiddenBookings[o.k] === 1 || !o.gone;
              return (
                <li
                  key={o.k}
                  className="flex flex-wrap items-center justify-between gap-2 text-[13px]"
                >
                  <div>
                    <b className="text-[var(--nl-ink)] tabular-nums">
                      {clockLabel(o.st)}
                    </b>{" "}
                    <span className="text-[var(--nl-ink)] font-medium">
                      {o.cu || `#${o.id}`}
                    </span>{" "}
                    — {getGoneReason(o, hiddenBookings)}
                  </div>
                  {isAdmin && canRestore ? (
                    <button
                      type="button"
                      disabled={busyKey === o.k}
                      onClick={async () => {
                        setBusyKey(o.k);
                        try {
                          await onToggleHide(o.k, false);
                        } finally {
                          setBusyKey(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-full border border-[var(--nl-border)] bg-[var(--nl-surface-muted)] text-[var(--nl-ink)] text-xs font-semibold nl-press"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      Voltar pra agenda
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
