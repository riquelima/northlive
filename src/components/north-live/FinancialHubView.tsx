"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  DollarSign,
  ExternalLink,
  MessageCircle,
  Users,
  Wallet,
} from "lucide-react";
import {
  computeCleanerPayroll,
  computeMoneyOnTable,
  getWeekDayKeys,
} from "@/lib/north-live/insights-engine";
import { addDays, etParts, formatTime, shortDate } from "@/lib/north-live/time";
import type {
  AlertItem,
  ManualPaymentEntry,
  ScheduledBooking,
  StatusEvent,
} from "@/lib/north-live/types";
import { AlertsAndPaymentsView } from "./AlertsAndPaymentsView";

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
}

type FinSubTab = "recebimentos" | "radar" | "folha";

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
  dismissedAlerts,
  onDismissAlert,
  paidManual,
  commissionPct,
  nowMs,
  onSaveManualPay,
  onUpdateCommission,
}: FinancialHubViewProps) {
  const [subTab, setSubTab] = useState<FinSubTab>("recebimentos");
  const [weekMode, setWeekMode] = useState<"calendar" | "rolling">("calendar");
  const [busyKey, setBusyKey] = useState<string | null>(null);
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

  return (
    <div className="space-y-3.5">
      {/* Sub-navigation Pills */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[var(--nl-surface)] border border-[var(--nl-border)]">
        <button
          type="button"
          onClick={() => setSubTab("recebimentos")}
          className={`min-h-[44px] px-1 min-[400px]:px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 nl-tap ${
            subTab === "recebimentos"
              ? "bg-[#0A2E3C] text-white dark:bg-[#0EC0E0] dark:text-[#06212C]"
              : "text-[var(--nl-muted)]"
          }`}
        >
          <DollarSign className="hidden min-[400px]:block w-3.5 h-3.5" aria-hidden="true" />
          <span className="whitespace-nowrap">Caixa</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab("radar")}
          className={`min-h-[44px] px-1 min-[400px]:px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 nl-tap ${
            subTab === "radar"
              ? "bg-[#0A2E3C] text-white dark:bg-[#0EC0E0] dark:text-[#06212C]"
              : "text-[var(--nl-muted)]"
          }`}
        >
          <AlertTriangle className="hidden min-[400px]:block w-3.5 h-3.5" aria-hidden="true" />
          <span className="whitespace-nowrap">Na Mesa</span>
          {moneyRadar.items.length > 0 ? (
            <span className="px-1.5 py-0.2 rounded-full bg-[#D93636] text-white text-[10px] font-extrabold tabular-nums">
              {moneyRadar.items.length}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          onClick={() => setSubTab("folha")}
          className={`min-h-[44px] px-1 min-[400px]:px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 nl-tap ${
            subTab === "folha"
              ? "bg-[#0A2E3C] text-white dark:bg-[#0EC0E0] dark:text-[#06212C]"
              : "text-[var(--nl-muted)]"
          }`}
        >
          <Wallet className="hidden min-[400px]:block w-3.5 h-3.5" aria-hidden="true" />
          <span className="whitespace-nowrap">Folha</span>
        </button>
      </div>

      {subTab === "recebimentos" ? (
        <div className="space-y-3">
          <div className="rounded-2xl border border-[#0EC0E0]/35 bg-[#0EC0E0]/10 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <b className="block text-xs font-bold text-[#086A80] dark:text-[#46D3EC]">
                Zelle Automático + Square + Venmo + BILL.com
              </b>
              <p className="text-[11px] text-[var(--nl-muted)] leading-snug">
                Webhook n8n (`zellenorth`) + recibos do Gmail. Push para todos os aparelhos inscritos.
              </p>
            </div>
          </div>
          <AlertsAndPaymentsView
            mode="pag"
            alerts={alerts}
            bookingsByKey={bookingsByKey}
            hiddenBookings={hiddenBookings}
            dismissedAlerts={dismissedAlerts}
            onDismissAlert={onDismissAlert}
            paidManual={paidManual}
            nowMs={nowMs}
          />
        </div>
      ) : null}

      {subTab === "radar" ? (
        <div className="space-y-3.5">
          <div>
            <h2 className="text-xl font-bold tracking-tight">
              Radar · Dinheiro na Mesa
            </h2>
            <p className="text-xs text-[var(--nl-muted)] mt-0.5">
              Limpezas concluídas sem pagamento confirmado, cartões recusados e vagas sem cleaner atribuída.
            </p>
          </div>

          <div className="rounded-2xl bg-[#0A2E3C] text-white p-4 shadow-md border border-[#1D6480]/50">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#B3C8D1]">
                Total em risco / a receber
              </span>
              <span className="text-2xl font-extrabold tabular-nums text-[#F3C35B]">
                {formatUsd(moneyRadar.totalAtRisk)}
              </span>
            </div>
            <div className="grid grid-cols-2 min-[400px]:grid-cols-3 gap-2 mt-3 pt-3 border-t border-white/10 text-center">
              <div className="rounded-xl bg-white/5 px-2 py-2">
                <span className="block text-[10.5px] text-[#B3C8D1]">
                  Em aberto
                </span>
                <b className="block text-xs font-bold tabular-nums mt-0.5">
                  {formatUsd(moneyRadar.unpaidAmount)}
                </b>
              </div>
              <div className="rounded-xl bg-white/5 px-2 py-2">
                <span className="block text-[10.5px] text-[#B3C8D1]">
                  Cartão recusado
                </span>
                <b className="block text-xs font-bold tabular-nums mt-0.5 text-[#FF8B8B]">
                  {formatUsd(moneyRadar.declinedAmount)}
                </b>
              </div>
              <div className="rounded-xl bg-white/5 px-2 py-2 col-span-2 min-[400px]:col-span-1">
                <span className="block text-[10.5px] text-[#B3C8D1]">
                  Sem cleaner
                </span>
                <b className="block text-xs font-bold tabular-nums mt-0.5 text-[#F3C35B]">
                  {formatUsd(moneyRadar.unassignedAmount)}
                </b>
              </div>
            </div>
          </div>

          {!moneyRadar.items.length ? (
            <div className="rounded-2xl border border-[var(--nl-border)] bg-[var(--nl-surface)] p-8 text-center">
              <CheckCircle2 className="w-7 h-7 text-[#1F9D5A] mx-auto mb-2" />
              <p className="text-sm font-semibold">Tudo conciliado!</p>
              <p className="text-xs text-[var(--nl-muted)] mt-1">
                Nenhuma pendência financeira nos últimos 7 dias.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {moneyRadar.items.map(({ booking: b, expectedAmount, reason, reasonLabel }) => {
                const badgeHex =
                  reason === "card_declined"
                    ? "#D93636"
                    : reason === "unassigned"
                      ? "#E2701A"
                      : "#C99700";
                const waPhone = cleanPhoneForWhatsApp(b.ph);
                const firstName = (b.cu || "").split(" ")[0] || "there";
                const waText = encodeURIComponent(
                  `Hi ${firstName}! Here is your North Cleaning ATL balance of $${expectedAmount.toFixed(2)} for your cleaning on ${shortDate(b.day)}. You can pay via Zelle or Venmo anytime — thank you!`,
                );

                return (
                  <div
                    key={b.k}
                    style={{ borderLeftColor: badgeHex }}
                    className="rounded-2xl border border-[var(--nl-border)] border-l-[5px] bg-[var(--nl-surface)] p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span
                          style={{ color: badgeHex }}
                          className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide"
                        >
                          {reason === "card_declined" ? (
                            <CreditCard className="w-3.5 h-3.5" />
                          ) : null}
                          {reasonLabel}
                        </span>
                        <h4 className="text-[15.5px] font-bold leading-snug break-words">
                          {b.cu || `Booking #${b.id}`}
                        </h4>
                        <p className="text-xs text-[var(--nl-muted)]">
                          {shortDate(b.day)} · {formatTime(b.st)}
                          {b.pr?.length ? ` · ${b.pr.join(", ")}` : ""}
                        </p>
                      </div>
                      <b className="text-base font-extrabold tabular-nums flex-none">
                        {formatUsd(expectedAmount)}
                      </b>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {reason !== "unassigned" ? (
                        <button
                          type="button"
                          disabled={busyKey === b.k}
                          onClick={() => void quickMarkPaid(b, expectedAmount)}
                          className="min-h-[44px] px-3 rounded-xl bg-[#1F9D5A] text-white text-xs font-bold inline-flex items-center gap-1.5 nl-tap disabled:opacity-60"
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
                          className="min-h-[44px] px-3 rounded-xl bg-[#0A7A92]/15 text-[#086A80] dark:text-[#46D3EC] text-xs font-bold inline-flex items-center gap-1.5"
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
                          className="min-h-[44px] px-2.5 rounded-xl border border-[var(--nl-border)] text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          #{b.id}
                        </a>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {subTab === "folha" ? (
        <div className="space-y-3.5">
          <div className="flex items-start justify-between gap-2 max-[399px]:flex-col">
            <div className="min-w-0">
              <h2 className="text-xl font-bold tracking-tight max-[399px]:text-lg max-[399px]:whitespace-nowrap">
                Fechamento & Folha
              </h2>
              <p className="text-xs text-[var(--nl-muted)] mt-0.5">
                Produção semanal por cleaner, horas reais registradas e cálculo de repasse.
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] p-0.5 flex-none">
              <button
                type="button"
                onClick={() => setWeekMode("calendar")}
                className={`min-h-[44px] px-3 rounded-lg text-[11px] font-bold nl-tap ${
                  weekMode === "calendar"
                    ? "bg-[#0A2E3C] text-white dark:bg-[#0EC0E0] dark:text-[#06212C]"
                    : "text-[var(--nl-muted)]"
                }`}
              >
                Seg–Dom
              </button>
              <button
                type="button"
                onClick={() => setWeekMode("rolling")}
                className={`min-h-[44px] px-3 rounded-lg text-[11px] font-bold nl-tap ${
                  weekMode === "rolling"
                    ? "bg-[#0A2E3C] text-white dark:bg-[#0EC0E0] dark:text-[#06212C]"
                    : "text-[var(--nl-muted)]"
                }`}
              >
                Próx. 7d
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-[#0A2E3C] text-white p-4 shadow-md border border-[#1D6480]/50 space-y-3">
            <div className="grid grid-cols-2 min-[400px]:grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-white/5 px-2 py-2">
                <span className="block text-[10.5px] text-[#B3C8D1]">
                  Bruto semana
                </span>
                <b className="block text-sm font-extrabold tabular-nums mt-0.5">
                  {formatUsd(payroll.totalGross)}
                </b>
              </div>
              <div className="rounded-xl bg-white/5 px-2 py-2">
                <span className="block text-[10.5px] text-[#B3C8D1]">
                  Folha ({commissionPct}%)
                </span>
                <b className="block text-sm font-extrabold tabular-nums mt-0.5 text-[#0EC0E0]">
                  {formatUsd(payroll.totalPayout)}
                </b>
              </div>
              <div className="rounded-xl bg-white/5 px-2 py-2 col-span-2 min-[400px]:col-span-1">
                <span className="block text-[10.5px] text-[#B3C8D1]">
                  Saldo North
                </span>
                <b className="block text-sm font-extrabold tabular-nums mt-0.5 text-[#5EE89D]">
                  {formatUsd(payroll.totalGross - payroll.totalPayout)}
                </b>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2 border-t border-white/10">
              <span className="text-xs text-[#D7E5EA] font-medium">
                Percentual de repasse às cleaners:
              </span>
              <div className="grid grid-cols-5 gap-1">
                {[40, 45, 50, 55, 60].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => void onUpdateCommission(pct)}
                    className={`min-h-[44px] min-w-0 px-1 rounded-lg text-[11px] font-bold nl-tap ${
                      commissionPct === pct
                        ? "bg-[#0EC0E0] text-[#06212C]"
                        : "bg-white/10 text-white"
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {payroll.rows.map((row) => (
              <div
                key={row.cleaner}
                className="rounded-2xl border border-[var(--nl-border)] bg-[var(--nl-surface)] p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#0A7A92] dark:text-[#46D3EC]" />
                      <h4 className="text-[15px] font-bold leading-snug break-words">
                        {row.teamLabel !== row.cleaner
                          ? `${row.teamLabel} (${row.cleaner})`
                          : row.cleaner}
                      </h4>
                    </div>
                    <p className="text-xs text-[var(--nl-muted)] mt-0.5 tabular-nums">
                      {row.totalJobs} agendadas · {row.doneJobs} feitas
                      {row.workedMinutes > 0
                        ? ` · ${formatHours(row.workedMinutes)} em campo`
                        : ""}
                    </p>
                  </div>
                  <div className="text-right flex-none">
                    <b className="block text-base font-extrabold tabular-nums text-[#0A7A92] dark:text-[#46D3EC]">
                      {formatUsd(row.payoutAmount)}
                    </b>
                    <span className="block text-[10.5px] text-[var(--nl-muted)] tabular-nums">
                      de {formatUsd(row.grossRevenue)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
