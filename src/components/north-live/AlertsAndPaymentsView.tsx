"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Mail, Megaphone, Send, Trash2 } from "./fa-icons";
import {
  ALERT_KIND_META,
  CRITICAL_ALERT_KINDS,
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
import { EmptyCard, GlassHero, ScreenTitle, Segmented, SolidChip } from "./MobileUI";

interface AlertsAndPaymentsViewProps {
  mode: "alertas" | "pag";
  alerts: AlertItem[];
  bookingsByKey: Record<string, ScheduledBooking>;
  hiddenBookings: Record<string, 1 | -1>;
  dismissedAlerts?: Record<string, 1>;
  onDismissAlert?: (id: string) => void;
  paidManual: Record<string, ManualPaymentEntry>;
  nowMs: number;
  isAdmin?: boolean;
  onSendBroadcast?: (payload: {
    title: string;
    message: string;
    audience: "team" | "all";
  }) => Promise<{
    sent: number;
    totalTargets: number;
    whatsapp?: { configured: boolean; ok: boolean; error?: string };
  }>;
}

const formatUsd = (val: number) =>
  "$" +
  val.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/** Only the newest cards mount at once; a week can hold hundreds of alerts. */
const PAGE_SIZE = 40;

const RESERVA_KINDS = new Set<MessageKind>([
  "newb",
  "unas",
  "movu",
  "mod",
  "post",
  "canc",
  "creq",
  "sreq",
  "bdec",
  "acc",
  "chk",
]);

const RECEIVED_KINDS = new Set<MessageKind>(["rcv", "dep", "pay", "ref", "tip"]);

type AlertGroup = "all" | "critical" | "bookings" | "received" | "pending";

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
      data-no-tab-swipe="alert-card"
      style={{
        contentVisibility: "auto",
        containIntrinsicSize: "auto 120px",
      }}
      className="relative overflow-hidden rounded-[20px]"
    >
      {swipingActive ? (
        <div
          aria-hidden="true"
          className={`absolute inset-0 rounded-[20px] bg-[#d93636] text-white flex items-center px-4 text-xs font-bold gap-1.5 ${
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
        className="relative nl-card rounded-[20px] border-l-[5px] p-4 flex flex-col gap-2 touch-pan-y select-none cursor-grab active:cursor-grabbing"
      >
        <div className="flex items-center justify-between gap-2">
          <SolidChip hex={hex}>
            {label}
            {item.amt ? ` · ${item.amt}` : ""}
          </SolidChip>
          <span className="nl-mono text-[var(--nl-muted)] tabular-nums whitespace-nowrap">
            {item.b ? `#${item.b}` : relativeWhen(item.t, nowMs)}
          </span>
        </div>

        <h3 className="nl-title text-[var(--nl-ink)] break-words">{title}</h3>

        {detail ? (
          <p className="nl-body-sm text-[var(--nl-muted)] break-words">{detail}</p>
        ) : null}

        {item.k !== "notice" || item.b ? (
          <div className="flex flex-wrap gap-3 pt-1">
            {item.k !== "notice" ? (
              <a
                href={`https://mail.google.com/mail/u/0/#all/${encodeURIComponent(item.id)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 min-h-[44px] nl-label text-[var(--nl-bright)]"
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
                className="inline-flex items-center gap-1 min-h-[44px] nl-label text-[var(--nl-bright)]"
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
  isAdmin = false,
  onSendBroadcast,
}: AlertsAndPaymentsViewProps) {
  const [group, setGroup] = useState<AlertGroup>("all");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [noticeMessage, setNoticeMessage] = useState("");
  const [noticeSending, setNoticeSending] = useState(false);
  const [noticeFeedback, setNoticeFeedback] = useState<string | null>(null);
  const [noticeError, setNoticeError] = useState(false);
  const today = etParts(nowMs);
  const tabKey = mode === "alertas" ? "a" : "p";

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [mode, group]);

  const items = useMemo(() => {
    const cutoff = nowMs - 7 * 86_400_000;
    return alerts
      .filter((a) => {
        if (dismissedAlerts?.[a.id]) return false;
        const meta = ALERT_KIND_META[a.k];
        if (!meta) return false;
        const matchesTab = tabKey === "a" || meta.tab === tabKey;
        return matchesTab && a.t > cutoff;
      })
      .sort((a, b) => b.t - a.t);
  }, [alerts, dismissedAlerts, nowMs, tabKey]);

  const groupOptions = useMemo(() => {
    if (mode === "pag") {
      return [
        { id: "all" as const, label: "Todos" },
        { id: "received" as const, label: "Recebidos" },
        { id: "pending" as const, label: "Pendentes" },
      ];
    }
    return [
      { id: "all" as const, label: "Todos" },
      { id: "critical" as const, label: "Críticos" },
      { id: "bookings" as const, label: "Reservas" },
    ];
  }, [mode]);

  const visibleItems = useMemo(() => {
    return items.filter((a) => {
      if (group === "all") return true;
      if (group === "critical") return CRITICAL_ALERT_KINDS.has(a.k);
      if (group === "bookings") return RESERVA_KINDS.has(a.k);
      if (group === "received") return RECEIVED_KINDS.has(a.k);
      return !RECEIVED_KINDS.has(a.k);
    });
  }, [items, group]);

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

  async function handleSendNotice() {
    const message = noticeMessage.trim();
    if (!message || !onSendBroadcast || noticeSending) return;
    setNoticeSending(true);
    setNoticeFeedback(null);
    setNoticeError(false);
    try {
      const res = await onSendBroadcast({ title: "", message, audience: "all" });
      setNoticeMessage("");
      const waText = res.whatsapp?.ok
        ? " e no grupo do WhatsApp"
        : res.whatsapp?.configured
          ? " (WhatsApp falhou)"
          : "";
      setNoticeFeedback(
        res.sent > 0
          ? `Aviso enviado para ${res.sent} aparelho(s)${waText}.`
          : `Aviso publicado nos Alertas${waText}.`,
      );
      setNoticeError(Boolean(res.whatsapp && !res.whatsapp.ok));
    } catch (err) {
      setNoticeError(true);
      setNoticeFeedback(
        err instanceof Error ? err.message : "Não foi possível enviar o aviso.",
      );
    } finally {
      setNoticeSending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ScreenTitle
        title={mode === "alertas" ? "Alertas" : "Pagamentos"}
        meta="Últimos 7 dias"
      />

      {mode === "alertas" && isAdmin && onSendBroadcast ? (
        <GlassHero>
          <div className="flex items-center justify-between gap-2">
            <h2 className="nl-headline text-[var(--nl-ink)]">Enviar Aviso / Push</h2>
            <Megaphone className="w-5 h-5 text-[var(--nl-bright)]" aria-hidden="true" />
          </div>
          <input
            type="text"
            maxLength={300}
            value={noticeMessage}
            onChange={(e) => setNoticeMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleSendNotice();
            }}
            placeholder="Escreva a notificação para a equipe…"
            className="nl-input"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="nl-body-sm text-[var(--nl-muted)]">
              App + grupo do WhatsApp
            </span>
            <button
              type="button"
              disabled={noticeSending || !noticeMessage.trim()}
              onClick={() => void handleSendNotice()}
              className="nl-btn-primary min-h-[40px] text-[11px] disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              {noticeSending ? "Enviando…" : "Enviar Agora"}
            </button>
          </div>
          {noticeFeedback ? (
            <p
              className={`nl-body-sm ${noticeError ? "text-[var(--nl-danger-text)]" : "text-[var(--nl-success-text)]"}`}
            >
              {noticeFeedback}
            </p>
          ) : null}
        </GlassHero>
      ) : null}

      {mode === "pag" && dailyTotals ? (
        <GlassHero>
          <div className="flex items-baseline justify-between gap-2">
            <span className="nl-label uppercase tracking-wider text-[var(--nl-soft)]">
              Recebido hoje
            </span>
            <span className="nl-display text-[var(--nl-bright)] tabular-nums">
              {formatUsd(dailyTotals.total)}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--nl-border)]/60 text-center">
            <div className="nl-kpi-tile">
              <span className="nl-label text-[var(--nl-muted)]">Square</span>
              <span className="block nl-title tabular-nums mt-0.5">
                {formatUsd(dailyTotals.square)}
              </span>
            </div>
            <div className="nl-kpi-tile">
              <span className="nl-label text-[var(--nl-muted)]">Venmo</span>
              <span className="block nl-title tabular-nums mt-0.5">
                {formatUsd(dailyTotals.venmo)}
              </span>
            </div>
            <div className="nl-kpi-tile">
              <span className="nl-label text-[var(--nl-muted)]">Zelle</span>
              <span className="block nl-title tabular-nums mt-0.5">
                {formatUsd(dailyTotals.zelle)}
              </span>
            </div>
          </div>
        </GlassHero>
      ) : null}

      <Segmented
        options={groupOptions}
        value={group}
        onChange={setGroup}
        ariaLabel={`Filtrar ${mode === "alertas" ? "alertas" : "pagamentos"}`}
      />

      {!visibleItems.length ? (
        <EmptyCard>Nada nos últimos 7 dias.</EmptyCard>
      ) : (
        <div className="flex flex-col gap-2.5">
          {shownItems.map((item) => {
            const meta = ALERT_KIND_META[item.k] || {
              label: item.k,
              tab: tabKey,
              hex: "#64748b",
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
              className="w-full min-h-[44px] rounded-full border border-[var(--nl-border)] bg-[var(--nl-surface)] nl-label text-[var(--nl-ink)] nl-press"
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
