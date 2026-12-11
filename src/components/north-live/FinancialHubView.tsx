"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  ExternalLink,
  MessageCircle,
  Users,
  Wallet,
} from "./fa-icons";
import {
  computeCleanerPayroll,
  computeMoneyOnTable,
  getWeekDayKeys,
  parseUsdAmount,
} from "@/lib/north-live/insights-engine";
import { isBookingVisible, matchPayment } from "@/lib/north-live/schedule-engine";
import { useSwipeBack } from "@/lib/client/use-swipe-back";
import { addDays, etParts, formatTime, shortDate } from "@/lib/north-live/time";
import type {
  AlertItem,
  ManualPaymentEntry,
  ScheduledBooking,
  StatusEvent,
} from "@/lib/north-live/types";
import {
  EmptyCard,
  GlassHero,
  HeroStat,
  ScreenTitle,
  Segmented,
} from "./MobileUI";

interface FinancialHubViewProps {
  alerts: AlertItem[];
  bookingsByKey: Record<string, ScheduledBooking>;
  events: StatusEvent[];
  teams: Record<string, string>;
  hiddenBookings: Record<string, 1 | -1>;
  dismissedAlerts: Record<string, 1>;
  onDismissAlert: (id: string) => void;
  paidManual: Record<string, ManualPaymentEntry>;
  commissionPct: number;
  nowMs: number;
  onSaveManualPay: (key: string, entry: ManualPaymentEntry | null) => Promise<void>;
  onUpdateCommission: (pct: number) => Promise<void>;
  focusedKey?: string | null;
}

type FinView = "caixa" | "radar" | "folha";
type PayFilter = "all" | "due" | "paid";

const formatUsd = (val: number) =>
  "$" +
  val.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

function formatHours(minutes: number): string {
  if (minutes <= 0) return "0h";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

function cleanPhoneForWhatsApp(ph?: string): string | null {
  const digits = String(ph || "").replace(/\D/g, "");
  if (digits.length === 10) return `1${digits}`;
  if (digits.length >= 11) return digits;
  return null;
}

export function FinancialHubView({
  alerts,
  bookingsByKey,
  events,
  teams,
  hiddenBookings,
  paidManual,
  commissionPct,
  nowMs,
  onSaveManualPay,
  onUpdateCommission,
  focusedKey,
}: FinancialHubViewProps) {
  const [view, setView] = useState<FinView>("caixa");
  const [payFilter, setPayFilter] = useState<PayFilter>("all");
  const [weekMode, setWeekMode] = useState<"calendar" | "rolling">("calendar");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  useSwipeBack(() => setView("caixa"), { enabled: view !== "caixa" });
  const today = etParts(nowMs);

  const moneyRadar = useMemo(
    () =>
      computeMoneyOnTable(
        bookingsByKey,
        alerts,
        paidManual,
        hiddenBookings,
        nowMs,
      ),
    [alerts, bookingsByKey, hiddenBookings, nowMs, paidManual],
  );

  const payrollDayKeys = useMemo(() => {
    if (weekMode === "rolling") {
      return Array.from({ length: 7 }, (_, i) => addDays(today, i).key);
    }
    return getWeekDayKeys(today.key);
  }, [today, weekMode]);

  const payroll = useMemo(
    () =>
      computeCleanerPayroll(
        bookingsByKey,
        events,
        alerts,
        teams,
        hiddenBookings,
        payrollDayKeys,
        commissionPct,
        nowMs,
      ),
    [
      alerts,
      bookingsByKey,
      commissionPct,
      events,
      hiddenBookings,
      nowMs,
      payrollDayKeys,
      teams,
    ],
  );

  const paymentRows = useMemo(() => {
    return Object.values(bookingsByKey)
      .filter(
        (b) => b.day === today.key && isBookingVisible(b, hiddenBookings, nowMs),
      )
      .sort(
        (a, b) =>
          (a.st ?? 9999) - (b.st ?? 9999) ||
          String(a.cu).localeCompare(String(b.cu)),
      )
      .map((b) => ({
        booking: b,
        pay: matchPayment(b, alerts, paidManual),
        amount: parseUsdAmount(b.to),
      }));
  }, [alerts, bookingsByKey, hiddenBookings, nowMs, paidManual, today.key]);

  const filteredPayments = useMemo(
    () =>
      paymentRows.filter(({ pay }) =>
        payFilter === "all" ? true : payFilter === "paid" ? Boolean(pay) : !pay,
      ),
    [paymentRows, payFilter],
  );

  const dueCount = paymentRows.filter(({ pay }) => !pay).length;
  const paidCount = paymentRows.length - dueCount;

  async function quickMarkPaid(booking: ScheduledBooking, amount: number) {
    setBusyKey(booking.k);
    try {
      await onSaveManualPay(booking.k, {
        a: amount > 0 ? amount.toFixed(2) : "0.00",
        v: /venmo/i.test(booking.pm || "")
          ? "Venmo"
          : /card|credit|cc/i.test(booking.pm || "")
            ? "Cartão"
            : "Zelle",
        t: Date.now(),
      });
    } finally {
      setBusyKey(null);
    }
  }

  useEffect(() => {
    if (!focusedKey) return;
    const t = window.setTimeout(() => {
      document
        .querySelectorAll<HTMLElement>("[data-booking-key]")
        .forEach((el) => {
          if (el.dataset.bookingKey === focusedKey) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        });
    }, 450);
    return () => window.clearTimeout(t);
  }, [focusedKey, view]);

  const backToCaixa = (
    <div className="sticky top-0 z-20 -mx-4 -mt-4 px-4 pt-4 pb-2 nl-glass-header nl-subpage-header flex items-center gap-2">
      <button
        type="button"
        onClick={() => setView("caixa")}
        className="nl-back-pill nl-press"
        aria-label="Voltar para Pagamentos"
      >
        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
        Caixa
      </button>
    </div>
  );

  if (view === "radar") {
    return (
      <div className="flex flex-col gap-4 nl-screen-enter-back">
        {backToCaixa}
        <ScreenTitle title="Na Mesa" meta="Últimos 7 dias" />

        <GlassHero>
          <div className="flex items-baseline justify-between gap-2">
            <span className="nl-label uppercase tracking-wider text-[var(--nl-soft)]">
              Total em risco / a receber
            </span>
            <span className="nl-display text-[var(--nl-gold)] tabular-nums">
              {formatUsd(moneyRadar.totalAtRisk)}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--nl-border)]/60">
            <HeroStat label="Em aberto" value={formatUsd(moneyRadar.unpaidAmount)} />
            <HeroStat
              label="Cartão recusado"
              value={formatUsd(moneyRadar.declinedAmount)}
              tone="primary"
            />
            <HeroStat
              label="Sem cleaner"
              value={formatUsd(moneyRadar.unassignedAmount)}
            />
          </div>
        </GlassHero>

        {!moneyRadar.items.length ? (
          <div className="nl-card p-8 text-center">
            <CheckCircle2 className="w-7 h-7 text-[#1f9d5a] mx-auto mb-2" />
            <p className="nl-title">Tudo conciliado!</p>
            <p className="nl-body-sm text-[var(--nl-muted)] mt-1">
              Nenhuma pendência financeira nos últimos 7 dias.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {moneyRadar.items.map(({ booking: b, expectedAmount, reason, reasonLabel }) => {
              const badgeHex =
                reason === "card_declined"
                  ? "#d93636"
                  : reason === "unassigned"
                    ? "#e2701a"
                    : "#c99700";
              const waPhone = cleanPhoneForWhatsApp(b.ph);
              const firstName = (b.cu || "").split(" ")[0] || "there";
              const waText = encodeURIComponent(
                `Hi ${firstName}! Here is your North Cleaning ATL balance of $${expectedAmount.toFixed(2)} for your cleaning on ${shortDate(b.day)}. You can pay via Zelle or Venmo anytime — thank you!`,
              );

              return (
                <article
                  key={b.k}
                  className="nl-card p-4 flex flex-col gap-2"
                  style={{ borderLeftColor: badgeHex, borderLeftWidth: 5 }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span
                        style={{ color: badgeHex }}
                        className="inline-flex items-center gap-1 nl-label uppercase tracking-wide"
                      >
                        {reason === "card_declined" ? (
                          <CreditCard className="w-3.5 h-3.5" />
                        ) : null}
                        {reasonLabel}
                      </span>
                      <h2 className="nl-title text-[var(--nl-ink)] break-words">
                        {b.cu || `Booking #${b.id}`}
                      </h2>
                      <p className="nl-body-sm text-[var(--nl-muted)]">
                        {shortDate(b.day)} · {formatTime(b.st)}
                        {b.pr?.length ? ` · ${b.pr.join(", ")}` : ""}
                      </p>
                    </div>
                    <b className="nl-title tabular-nums flex-none text-[var(--nl-bright)]">
                      {formatUsd(expectedAmount)}
                    </b>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {reason !== "unassigned" ? (
                      <button
                        type="button"
                        disabled={busyKey === b.k}
                        onClick={() => void quickMarkPaid(b, expectedAmount)}
                        className="min-h-[40px] px-3 rounded-full bg-[#1f9d5a] text-white nl-label inline-flex items-center gap-1.5 nl-press disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {busyKey === b.k ? "Salvando..." : "Marcar Pago"}
                      </button>
                    ) : null}
                    {waPhone && reason !== "unassigned" ? (
                      <a
                        href={`https://wa.me/${waPhone}?text=${waText}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[40px] px-3 rounded-full bg-[var(--nl-fill)]/15 text-[var(--nl-bright)] nl-label inline-flex items-center gap-1.5"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Cobrar
                      </a>
                    ) : null}
                    {b.id ? (
                      <a
                        href={`https://northcleaning.bookingkoala.com/admin/booking/reschedule/1/1/${encodeURIComponent(b.id)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[40px] px-2.5 rounded-full border border-[var(--nl-border)] nl-label inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        #{b.id}
                      </a>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (view === "folha") {
    return (
      <div className="flex flex-col gap-4 nl-screen-enter-back">
        {backToCaixa}
        <ScreenTitle title="Folha" meta="Fechamento da semana" />

        <Segmented
          options={[
            { id: "calendar" as const, label: "Seg–Dom" },
            { id: "rolling" as const, label: "Próx. 7 dias" },
          ]}
          value={weekMode}
          onChange={setWeekMode}
          ariaLabel="Período da folha"
          className="grid-cols-2"
        />

        <GlassHero>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="nl-kpi-tile">
              <span className="nl-label text-[var(--nl-muted)]">Bruto semana</span>
              <b className="block nl-title tabular-nums mt-0.5">
                {formatUsd(payroll.totalGross)}
              </b>
            </div>
            <div className="nl-kpi-tile">
              <span className="nl-label text-[var(--nl-muted)]">
                Folha ({commissionPct}%)
              </span>
              <b className="block nl-title tabular-nums mt-0.5 text-[var(--nl-bright)]">
                {formatUsd(payroll.totalPayout)}
              </b>
            </div>
            <div className="nl-kpi-tile">
              <span className="nl-label text-[var(--nl-muted)]">Saldo North</span>
              <b className="block nl-title tabular-nums mt-0.5 text-[var(--nl-success-text)]">
                {formatUsd(payroll.totalGross - payroll.totalPayout)}
              </b>
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-2 border-t border-[var(--nl-border)]/60">
            <span className="nl-body-sm text-[var(--nl-muted)] font-medium">
              Percentual de repasse às cleaners:
            </span>
            <div className="grid grid-cols-5 gap-1.5">
              {[40, 45, 50, 55, 60].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => void onUpdateCommission(pct)}
                  className={`min-h-[40px] min-w-0 px-1 rounded-full nl-label nl-press ${
                    commissionPct === pct
                      ? "bg-[var(--nl-fill)] text-[var(--nl-ink)]"
                      : "bg-[var(--nl-surface-muted)] text-[var(--nl-ink)]"
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>
        </GlassHero>

        <div className="flex flex-col gap-2.5">
          {payroll.rows.map((row) => (
            <article
              key={row.cleaner}
              className="nl-card p-4 flex flex-col gap-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[var(--nl-bright)]" aria-hidden="true" />
                    <h2 className="nl-title break-words">
                      {row.teamLabel !== row.cleaner
                        ? `${row.teamLabel} (${row.cleaner})`
                        : row.cleaner}
                    </h2>
                  </div>
                  <p className="nl-body-sm text-[var(--nl-muted)] mt-0.5 tabular-nums">
                    {row.totalJobs} agendadas · {row.doneJobs} feitas
                    {row.workedMinutes > 0
                      ? ` · ${formatHours(row.workedMinutes)} em campo`
                      : ""}
                  </p>
                </div>
                <div className="text-right flex-none">
                  <b className="block nl-title tabular-nums text-[var(--nl-bright)]">
                    {formatUsd(row.payoutAmount)}
                  </b>
                  <span className="block nl-label text-[var(--nl-muted)] tabular-nums">
                    de {formatUsd(row.grossRevenue)}
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ScreenTitle
        title="Pagamentos"
        meta={`Hoje · ${String(today.d).padStart(2, "0")} ${["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"][today.m - 1]}`}
      />

      <GlassHero>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="nl-label uppercase tracking-wider text-[var(--nl-soft)]">
              Total faturado
            </p>
            <p className="nl-display tabular-nums mt-1 text-[var(--nl-ink)]">
              {formatUsd(payroll.totalGross)}
            </p>
          </div>
          <span className="inline-flex items-center px-3 py-1 rounded-full bg-[var(--nl-fill)]/20 border border-[var(--nl-primary)]/40 text-[var(--nl-bright)] nl-label whitespace-nowrap">
            Zelle / Venmo / CC
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--nl-border)]/60">
          <HeroStat
            label="A confirmar"
            value={formatUsd(moneyRadar.unpaidAmount)}
            tone="primary"
          />
          <HeroStat
            label="Repasse cleaners"
            value={formatUsd(payroll.totalPayout)}
          />
        </div>
      </GlassHero>

      <Segmented
        options={[
          { id: "all" as const, label: "Todos" },
          { id: "due" as const, label: `A receber${dueCount ? ` (${dueCount})` : ""}` },
          { id: "paid" as const, label: `Pagos${paidCount ? ` (${paidCount})` : ""}` },
        ]}
        value={payFilter}
        onChange={setPayFilter}
        ariaLabel="Filtrar pagamentos"
      />

      <section className="flex flex-col gap-2.5" aria-label="Pagamentos do dia">
        {!filteredPayments.length ? (
          <EmptyCard>
            {paymentRows.length
              ? "Nenhum pagamento neste filtro."
              : "Sem limpezas para hoje."}
          </EmptyCard>
        ) : (
          filteredPayments.map(({ booking: b, pay, amount }) => {
            const cleaners =
              b.pr && b.pr.length
                ? b.pr.map((n) => teams[n] || n).join(", ")
                : "Sem cleaner";
            return (
              <article
                key={b.k}
                data-booking-key={b.k}
                className={`nl-card p-4 flex items-center justify-between gap-3 ${
                  focusedKey === b.k ? "ring-2 ring-[var(--nl-primary)]" : ""
                }`}
              >
                <div className="min-w-0 flex flex-col gap-0.5">
                  <h2 className="nl-title text-[var(--nl-ink)] break-words">
                    {b.cu || `Booking #${b.id}`}
                  </h2>
                  <p className="nl-body-sm text-[var(--nl-muted)] break-words">
                    {cleaners} · {b.pm || "Zelle or Venmo"}
                  </p>
                  <p className="nl-mono text-[var(--nl-muted)] tabular-nums">
                    {formatTime(b.st)}
                    {b.id ? ` · #${b.id}` : ""}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1 flex-none">
                  <span className="nl-headline text-[var(--nl-bright)] tabular-nums">
                    {b.to || formatUsd(amount)}
                  </span>
                  {pay ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#1f9d5a] text-[#232323] nl-label">
                      Pago
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busyKey === b.k}
                      onClick={() => void quickMarkPaid(b, amount)}
                      className="px-3 py-1 rounded-full bg-[var(--nl-fill)]/20 text-[var(--nl-soft)] border border-[var(--nl-primary)]/40 nl-label nl-press disabled:opacity-60"
                    >
                      {busyKey === b.k ? "Salvando…" : "Confirmar"}
                    </button>
                  )}
                </div>
              </article>
            );
          })
        )}
      </section>

      <div className="nl-card nl-divide overflow-hidden">
        <button
          type="button"
          onClick={() => setView("radar")}
          className="w-full nl-row min-h-[56px] flex items-center justify-between gap-3 text-left nl-press"
        >
          <span className="min-w-0 flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[var(--nl-gold)] flex-none" aria-hidden="true" />
            <span className="min-w-0">
              <span className="nl-title block">Na mesa</span>
              <span className="nl-body-sm text-[var(--nl-muted)]">
                Pendências financeiras dos últimos 7 dias
              </span>
            </span>
          </span>
          <span className="flex items-center gap-1.5 flex-none">
            <b className="nl-label text-[var(--nl-gold)] tabular-nums">
              {formatUsd(moneyRadar.totalAtRisk)}
            </b>
            <ChevronRight className="w-4 h-4 text-[var(--nl-soft)]" aria-hidden="true" />
          </span>
        </button>
        <button
          type="button"
          onClick={() => setView("folha")}
          className="w-full nl-row min-h-[56px] flex items-center justify-between gap-3 text-left nl-press"
        >
          <span className="min-w-0 flex items-center gap-2.5">
            <Wallet className="w-4 h-4 text-[var(--nl-bright)] flex-none" aria-hidden="true" />
            <span className="min-w-0">
              <span className="nl-title block">Folha da semana</span>
              <span className="nl-body-sm text-[var(--nl-muted)]">
                Horas, produção e repasse por cleaner
              </span>
            </span>
          </span>
          <span className="flex items-center gap-1.5 flex-none">
            <b className="nl-label text-[var(--nl-bright)] tabular-nums">
              {formatUsd(payroll.totalPayout)}
            </b>
            <ChevronRight className="w-4 h-4 text-[var(--nl-soft)]" aria-hidden="true" />
          </span>
        </button>
      </div>
    </div>
  );
}
