"use client";

import React, { useMemo, useState } from "react";
import { ExternalLink, Mail } from "lucide-react";
import {
  ALERT_KIND_META,
  computeDailyPaymentTotals,
  isBookingVisible,
  normalizeName,
} from "@/lib/north-live/schedule-engine";
import {
  dayNumber,
  etParts,
  formatTime,
  relativeWhen,
  shortDate,
} from "@/lib/north-live/time";
import type {
  AlertItem,
  ManualPaymentEntry,
  MessageKind,
  ScheduledBooking,
} from "@/lib/north-live/types";

interface AlertsAndPaymentsViewProps {
  mode: "alertas" | "pag";
  alerts: AlertItem[];
  bookingsByKey: Record<string, ScheduledBooking>;
  hiddenBookings: Record<string, 1 | -1>;
  paidManual: Record<string, ManualPaymentEntry>;
  nowMs: number;
}

const formatUsd = (val: number) =>
  "$" +
  val.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export function AlertsAndPaymentsView({
  mode,
  alerts,
  bookingsByKey,
  hiddenBookings,
  paidManual,
  nowMs,
}: AlertsAndPaymentsViewProps) {
  const [selectedKind, setSelectedKind] = useState<"all" | MessageKind>("all");
  const today = etParts(nowMs);
  const tabKey = mode === "alertas" ? "a" : "p";

  const items = useMemo(() => {
    const cutoff = nowMs - 7 * 86_400_000;
    return alerts
      .filter((a) => {
        const meta = ALERT_KIND_META[a.k];
        return meta?.tab === tabKey && a.t > cutoff;
      })
      .sort((a, b) => b.t - a.t);
  }, [alerts, nowMs, tabKey]);

  const distinctKinds = useMemo(
    () => [...new Set(items.map((a) => a.k))],
    [items],
  );

  const visibleItems = useMemo(
    () =>
      items.filter((a) => selectedKind === "all" || a.k === selectedKind),
    [items, selectedKind],
  );

  const dailyTotals = useMemo(
    () =>
      mode === "pag"
        ? computeDailyPaymentTotals(alerts, paidManual, today.key)
        : null,
    [alerts, mode, paidManual, today.key],
  );

  const allBookings = useMemo(() => Object.values(bookingsByKey), [bookingsByKey]);

  return (
    <div className="space-y-3.5">
      <div>
        <h2 className="text-xl font-bold tracking-tight">
          {mode === "alertas" ? "Alertas" : "Pagamentos"}
        </h2>
        <p className="text-xs text-[var(--nl-muted)] mt-0.5 leading-relaxed">
          {mode === "alertas"
            ? "Últimos 7 dias: cancelamentos, pedidos de cancelamento, reagendamentos, reservas novas, sem profissional, atrasos e sistema."
            : "Últimos 7 dias: Square, Venmo, Zelle manual, depósitos, cartão recusado, cartão novo, dinheiro/cheque, gorjetas e faturas."}
        </p>
      </div>

      {/* Daily Payment Hero Strip (Pagamentos tab) */}
      {mode === "pag" && dailyTotals ? (
        <div className="rounded-2xl bg-[#0A2E3C] text-white p-4 shadow-md border border-[#1D6480]/50">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#B3C8D1]">
              Recebido hoje
            </span>
            <span className="text-2xl font-extrabold tabular-nums text-[#0EC0E0]">
              {formatUsd(dailyTotals.total)}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-white/10 text-center">
            <div className="rounded-xl bg-white/5 px-2 py-2">
              <span className="block text-[11px] text-[#B3C8D1]">Square</span>
              <span className="block text-sm font-bold tabular-nums mt-0.5">
                {formatUsd(dailyTotals.square)}
              </span>
            </div>
            <div className="rounded-xl bg-white/5 px-2 py-2">
              <span className="block text-[11px] text-[#B3C8D1]">Venmo</span>
              <span className="block text-sm font-bold tabular-nums mt-0.5">
                {formatUsd(dailyTotals.venmo)}
              </span>
            </div>
            <div className="rounded-xl bg-white/5 px-2 py-2">
              <span className="block text-[11px] text-[#B3C8D1]">Zelle</span>
              <span className="block text-sm font-bold tabular-nums mt-0.5">
                {formatUsd(dailyTotals.zelle)}
              </span>
            </div>
          </div>
        </div>
      ) : null}

      {/* Filter Chips */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          aria-pressed={selectedKind === "all"}
          onClick={() => setSelectedKind("all")}
          className={`flex-none min-h-[38px] px-3.5 rounded-full text-xs font-semibold border nl-tap ${
            selectedKind === "all"
              ? "bg-[#0A2E3C] text-white border-[#0A2E3C] dark:bg-[#0EC0E0] dark:text-[#06212C] dark:border-[#0EC0E0]"
              : "bg-[var(--nl-surface)] border-[var(--nl-border)] text-[var(--nl-ink)]"
          }`}
        >
          Todos {items.length}
        </button>
        {distinctKinds.map((kind) => {
          const meta = ALERT_KIND_META[kind];
          if (!meta) return null;
          const count = items.filter((i) => i.k === kind).length;
          const active = selectedKind === kind;
          return (
            <button
              key={kind}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedKind(active ? "all" : kind)}
              className={`flex-none min-h-[38px] px-3.5 rounded-full text-xs font-semibold border nl-tap whitespace-nowrap ${
                active
                  ? "bg-[#0A2E3C] text-white border-[#0A2E3C] dark:bg-[#0EC0E0] dark:text-[#06212C] dark:border-[#0EC0E0]"
                  : "bg-[var(--nl-surface)] border-[var(--nl-border)] text-[var(--nl-ink)]"
              }`}
            >
              {meta.label} {count}
            </button>
          );
        })}
      </div>

      {/* Items List */}
      {!visibleItems.length ? (
        <div className="rounded-2xl border border-[var(--nl-border)] bg-[var(--nl-surface)] p-8 text-center">
          <p className="text-sm text-[var(--nl-muted)]">Nada nos últimos 7 dias.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {visibleItems.map((item) => {
            const meta = ALERT_KIND_META[item.k] || {
              label: item.k,
              tab: tabKey,
              hex: "#64748B",
            };
            const title =
              item.cu || (item.b ? `Booking #${item.b}` : meta.label);
            let detail = item.d;
            if (item.k === "rcv") {
              const matched = allBookings.find(
                (o) =>
                  isBookingVisible(o, hiddenBookings, nowMs) &&
                  normalizeName(o.cu) === normalizeName(item.cu) &&
                  Math.abs(dayNumber(o.day) - dayNumber(etParts(item.t).key)) <= 3,
              );
              if (matched) {
                detail = `${item.d} · limpeza de ${shortDate(matched.day)} ${formatTime(matched.st)}`;
              }
            }

            return (
              <div
                key={item.id}
                style={{ borderLeftColor: meta.hex }}
                className="rounded-2xl border border-[var(--nl-border)] border-l-[5px] bg-[var(--nl-surface)] p-3.5 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span
                      style={{ color: meta.hex }}
                      className="block text-xs font-bold uppercase tracking-wide"
                    >
                      {meta.label}
                      {item.amt ? ` · ${item.amt}` : ""}
                    </span>
                    <h4 className="text-[15.5px] font-bold leading-snug break-words">
                      {title}
                    </h4>
                  </div>
                  <time className="text-xs text-[var(--nl-muted)] tabular-nums whitespace-nowrap pt-0.5">
                    {relativeWhen(item.t, nowMs)}
                  </time>
                </div>

                {detail ? (
                  <p className="text-[13px] text-[var(--nl-muted)] leading-relaxed break-words">
                    {detail}
                  </p>
                ) : null}

                {item.k !== "notice" || item.b ? (
                  <div className="flex flex-wrap gap-3 pt-1 text-xs font-semibold">
                    {item.k !== "notice" ? (
                      <a
                        href={`https://mail.google.com/mail/u/0/#all/${encodeURIComponent(item.id)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 min-h-[34px] text-[#0A7A92] dark:text-[#46D3EC]"
                      >
                        <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                        Ver e-mail
                      </a>
                    ) : null}
                    {item.b ? (
                      <a
                        href={`https://northcleaning.bookingkoala.com/admin/booking/reschedule/1/1/${encodeURIComponent(item.b)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 min-h-[34px] text-[#0A7A92] dark:text-[#46D3EC]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        Booking #{item.b}
                      </a>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
