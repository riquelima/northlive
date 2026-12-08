"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Mail, Trash2 } from "lucide-react";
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
  dismissedAlerts?: Record<string, 1>;
  onDismissAlert?: (id: string) => void;
  paidManual: Record<string, ManualPaymentEntry>;
  nowMs: number;
}

const formatUsd = (val: number) =>
  "$" +
  val.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/** Only the newest cards mount at once; a week can hold hundreds of alerts. */
const PAGE_SIZE = 40;

interface SwipeableAlertCardProps {
  item: AlertItem;
  title: string;
  detail: string;
  label: string;
  hex: string;
  nowMs: number;
  onDismiss?: (id: string) => void;
}

function SwipeableAlertCard({
  item,
  title,
  detail,
  label,
  hex,
  nowMs,
  onDismiss,
}: SwipeableAlertCardProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [dismissing, setDismissing] = useState(false);
  const swipeRef = useRef<{ x: number; y: number; dragging: boolean } | null>(null);
  const suppressClickRef = useRef(false);

  function triggerDismiss(direction: number) {
    if (!onDismiss || dismissing) return;
    setDismissing(true);
    setOffsetX(direction >= 0 ? 360 : -360);
    window.setTimeout(() => {
      onDismiss(item.id);
    }, 180);
  }

  function startSwipe(clientX: number, clientY: number) {
    if (!onDismiss || dismissing) return;
    suppressClickRef.current = false;
    swipeRef.current = { x: clientX, y: clientY, dragging: false };
  }

  function moveSwipe(clientX: number, clientY: number) {
    const start = swipeRef.current;
    if (!start || dismissing) return;
    const dx = clientX - start.x;
    const dy = clientY - start.y;
    if (!start.dragging) {
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        start.dragging = true;
        suppressClickRef.current = true;
      } else if (Math.abs(dy) > 12) {
        swipeRef.current = null;
        setOffsetX(0);
        return;
      } else {
        return;
      }
    }
    setOffsetX(dx);
  }

  function endSwipe() {
    const start = swipeRef.current;
    swipeRef.current = null;
    if (!start || !start.dragging) {
      setOffsetX(0);
      return;
    }
    if (Math.abs(offsetX) >= 72) {
      triggerDismiss(offsetX >= 0 ? 1 : -1);
    } else {
      setOffsetX(0);
    }
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 80);
  }

  const swipingActive = Math.abs(offsetX) > 4 || dismissing;

  return (
    <div
      style={{
        contentVisibility: "auto",
        containIntrinsicSize: "auto 120px",
      }}
      className="relative overflow-hidden rounded-2xl"
    >
      {swipingActive ? (
        <div
          aria-hidden="true"
          className={`absolute inset-0 rounded-2xl bg-[#D93636] text-white flex items-center px-4 text-xs font-bold gap-1.5 ${
            offsetX < 0 ? "justify-end" : "justify-start"
          }`}
        >
          <Trash2 className="w-4 h-4" />
          <span>Limpar</span>
        </div>
      ) : null}

      <div
        onTouchStart={(e) => {
          if (e.touches[0]) startSwipe(e.touches[0].clientX, e.touches[0].clientY);
        }}
        onTouchMove={(e) => {
          if (e.touches[0]) moveSwipe(e.touches[0].clientX, e.touches[0].clientY);
        }}
        onTouchEnd={endSwipe}
        onTouchCancel={endSwipe}
        onPointerDown={(e) => {
          if (e.pointerType === "mouse" && e.button !== 0) return;
          startSwipe(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.pointerType === "mouse" && e.buttons === 0) return;
          moveSwipe(e.clientX, e.clientY);
        }}
        onPointerUp={endSwipe}
        onPointerCancel={endSwipe}
        onClickCapture={(e) => {
          if (suppressClickRef.current) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        style={{
          borderLeftColor: hex,
          transform: `translate3d(${offsetX}px, 0, 0)`,
          opacity: dismissing ? 0 : Math.max(0.35, 1 - Math.abs(offsetX) / 280),
          transition: swipeRef.current?.dragging
            ? "none"
            : "transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease",
        }}
        className="relative rounded-2xl border border-[var(--nl-border)] border-l-[5px] bg-[var(--nl-surface)] p-3.5 space-y-1.5 touch-pan-y select-none cursor-grab active:cursor-grabbing"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span
              style={{ color: hex }}
              className="block text-xs font-bold uppercase tracking-wide"
            >
              {label}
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
            className="inline-flex items-center gap-1 min-h-[44px] text-[#0A7A92] dark:text-[#46D3EC]"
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
                className="inline-flex items-center gap-1 min-h-[44px] text-[#0A7A92] dark:text-[#46D3EC]"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                Booking #{item.b}
              </a>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function AlertsAndPaymentsView({
  mode,
  alerts,
  bookingsByKey,
  hiddenBookings,
  dismissedAlerts,
  onDismissAlert,
  paidManual,
  nowMs,
}: AlertsAndPaymentsViewProps) {
  const [selectedKind, setSelectedKind] = useState<"all" | MessageKind>("all");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const today = etParts(nowMs);
  const tabKey = mode === "alertas" ? "a" : "p";

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [mode, selectedKind]);

  const items = useMemo(() => {
    const cutoff = nowMs - 7 * 86_400_000;
    return alerts
      .filter((a) => {
        if (dismissedAlerts?.[a.id]) return false;
        const meta = ALERT_KIND_META[a.k];
        if (!meta) return false;
        // Alertas espelha tudo (agenda, pagamentos e reviews); Pagamentos só "p".
        const matchesTab = tabKey === "a" || meta.tab === tabKey;
        return matchesTab && a.t > cutoff;
      })
      .sort((a, b) => b.t - a.t);
  }, [alerts, dismissedAlerts, nowMs, tabKey]);

  const distinctKinds = useMemo(
    () => [...new Set(items.map((a) => a.k))],
    [items],
  );

  const visibleItems = useMemo(
    () =>
      items.filter((a) => selectedKind === "all" || a.k === selectedKind),
    [items, selectedKind],
  );

  const shownItems = visibleItems.slice(0, visibleCount);
  const remainingItems = visibleItems.length - shownItems.length;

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
            ? "Últimos 7 dias: agendamentos, cancelamentos, pagamentos, depósitos e reviews, em ordem de chegada."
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
          <div className="grid grid-cols-2 min-[400px]:grid-cols-3 gap-2 mt-3 pt-3 border-t border-white/10 text-center">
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
            <div className="rounded-xl bg-white/5 px-2 py-2 col-span-2 min-[400px]:col-span-1">
              <span className="block text-[11px] text-[#B3C8D1]">Zelle</span>
              <span className="block text-sm font-bold tabular-nums mt-0.5">
                {formatUsd(dailyTotals.zelle)}
              </span>
            </div>
          </div>
        </div>
      ) : null}

      {/* Compact native filter for narrow phones; scrollable chips at wider widths */}
      <label htmlFor={`alert-kind-filter-${mode}`} className="sr-only">
        Filtrar {mode === "alertas" ? "alertas" : "pagamentos"} por tipo
      </label>
      <select
        id={`alert-kind-filter-${mode}`}
        value={selectedKind}
        onChange={(e) => setSelectedKind(e.target.value as "all" | MessageKind)}
        className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-sm"
      >
        <option value="all">Todos · {items.length}</option>
        {distinctKinds.map((kind) => {
          const meta = ALERT_KIND_META[kind];
          const count = items.filter((item) => item.k === kind).length;
          return (
            <option key={kind} value={kind}>
              {meta?.label || kind} · {count}
            </option>
          );
        })}
      </select>

      {/* Items List */}
      {!visibleItems.length ? (
        <div className="rounded-2xl border border-[var(--nl-border)] bg-[var(--nl-surface)] p-8 text-center">
          <p className="text-sm text-[var(--nl-muted)]">Nada nos últimos 7 dias.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {shownItems.map((item) => {
            const meta = ALERT_KIND_META[item.k] || {
              label: item.k,
              tab: tabKey,
              hex: "#64748B",
            };
            const title =
              item.cu || (item.b ? `Booking #${item.b}` : meta.label);
            let detail = item.d;
            if (item.k === "rcv") {
              const alertDay = Number.isFinite(item.t) ? etParts(item.t).key : "";
              const matched = alertDay
                ? allBookings.find(
                    (o) =>
                      isBookingVisible(o, hiddenBookings, nowMs) &&
                      normalizeName(o.cu) === normalizeName(item.cu) &&
                      /^\d{2}\/\d{2}\/\d{4}$/.test(o.day) &&
                      Math.abs(dayNumber(o.day) - dayNumber(alertDay)) <= 3,
                  )
                : undefined;
              if (matched) {
                detail = `${item.d} · limpeza de ${shortDate(matched.day)} ${formatTime(matched.st)}`;
              }
            }

            return (
              <SwipeableAlertCard
                key={item.id}
                item={item}
                title={title}
                detail={detail}
                label={meta.label}
                hex={meta.hex}
                nowMs={nowMs}
                onDismiss={onDismissAlert}
              />
            );
          })}
          {remainingItems > 0 ? (
            <button
              type="button"
              onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-sm font-semibold nl-tap"
            >
              Mostrar mais {Math.min(PAGE_SIZE, remainingItems)} · restam{" "}
              {remainingItems}
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
