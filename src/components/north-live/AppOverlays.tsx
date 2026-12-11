"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Bell, Search, X } from "./fa-icons";

export interface NotificationItem {
  id: string;
  kind: "alert" | "lead" | "payment";
  title: string;
  detail: string;
  at: number;
  tab: "agenda" | "alertas" | "pag" | "rev" | "lead";
  leadId?: string;
  bookingKey?: string;
  hex: string;
}

interface NotificationCenterProps {
  open: boolean;
  items: NotificationItem[];
  seenIds: Record<string, 1>;
  onClose: () => void;
  onOpen: (item: NotificationItem) => void;
  onMarkAllSeen: () => void;
}

export function NotificationCenter({
  open,
  items,
  seenIds,
  onClose,
  onOpen,
  onMarkAllSeen,
}: NotificationCenterProps) {
  if (!open) return null;
  return (
    <div
      className="nl-dialog-backdrop fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Central de notificações"
        className="nl-glass-dialog nl-dialog-in w-full max-w-[480px] max-h-[86dvh] flex flex-col rounded-t-[28px] sm:rounded-[28px] overflow-hidden"
      >
        <header className="flex items-center justify-between gap-3 px-4 pt-[max(16px,env(safe-area-inset-top))] pb-3 border-b border-white/10">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-5 h-5 text-[var(--nl-bright)]" aria-hidden="true" />
            <div>
              <h2 className="nl-headline text-[var(--nl-ink)]">Notificações</h2>
              <p className="nl-label text-[var(--nl-muted)]">
                Alertas, pagamentos e leads recentes
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 flex-none">
            <button
              type="button"
              onClick={onMarkAllSeen}
              className="min-h-[36px] px-3 rounded-full nl-label text-[var(--nl-soft)] nl-press"
            >
              Marcar lidas
            </button>
            <button
              type="button"
              aria-label="Fechar notificações"
              onClick={onClose}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--nl-muted)] nl-press"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto nl-scroll-region px-3 py-3 space-y-2">
          {!items.length ? (
            <p className="nl-body-sm text-[var(--nl-muted)] text-center py-8">
              Nenhuma notificação recente.
            </p>
          ) : (
            items.map((item) => {
              const seen = Boolean(seenIds[item.id]);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpen(item)}
                  className="w-full text-left rounded-[20px] border border-[var(--nl-border)] bg-[var(--nl-surface)]/60 p-3.5 flex items-start gap-3 nl-press"
                  style={{ borderLeftColor: item.hex, borderLeftWidth: 5 }}
                >
                  <span
                    aria-hidden="true"
                    className={`w-2 h-2 rounded-full mt-1.5 flex-none ${
                      seen ? "bg-[var(--nl-border)]" : "bg-[var(--nl-primary)]"
                    }`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="nl-title block text-[var(--nl-ink)] break-words">
                      {item.title}
                    </span>
                    <span className="nl-body-sm block text-[var(--nl-muted)] break-words line-clamp-2">
                      {item.detail}
                    </span>
                  </span>
                  <time className="nl-mono text-[var(--nl-muted)] tabular-nums whitespace-nowrap">
                    {new Date(item.at).toLocaleTimeString("pt-BR", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

interface GlobalSearchProps {
  open: boolean;
  bookings: Array<{ key: string; id: string; cu: string; day: string; cleaners: string }>;
  leads: Array<{ id: string; cu: string; who: string; ph?: string }>;
  alerts: Array<{ id: string; title: string; detail: string }>;
  onClose: () => void;
  onPickBooking: (key: string, day: string) => void;
  onPickLead: (id: string) => void;
  onPickAlert: () => void;
}

export function GlobalSearch({
  open,
  bookings,
  leads,
  alerts,
  onClose,
  onPickBooking,
  onPickLead,
  onPickAlert,
}: GlobalSearchProps) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return { bookings: [], leads: [], alerts: [] };
    const rank = (text: string) => {
      const t = text.toLowerCase();
      if (t === q) return 0;
      if (t.startsWith(q)) return 1;
      return 2;
    };
    return {
      bookings: bookings
        .filter(
          (b) =>
            b.cu.toLowerCase().includes(q) ||
            b.id.toLowerCase().includes(q) ||
            b.cleaners.toLowerCase().includes(q),
        )
        .sort((a, b) => rank(a.cu) - rank(b.cu) || rank(a.id) - rank(b.id))
        .slice(0, 6),
      leads: leads
        .filter(
          (l) =>
            l.cu.toLowerCase().includes(q) ||
            (l.ph || "").includes(q) ||
            l.who.toLowerCase().includes(q),
        )
        .sort((a, b) => rank(a.cu) - rank(b.cu))
        .slice(0, 6),
      alerts: alerts
        .filter(
          (a) =>
            a.title.toLowerCase().includes(q) || a.detail.toLowerCase().includes(q),
        )
        .slice(0, 4),
    };
  }, [alerts, bookings, leads, query]);

  if (!open) return null;
  const hasResults =
    results.bookings.length || results.leads.length || results.alerts.length;

  return (
    <div
      className="nl-dialog-backdrop fixed inset-0 z-50 flex items-start justify-center p-4 pt-[max(20px,env(safe-area-inset-top))]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Busca global"
        className="nl-glass-dialog nl-dialog-in w-full max-w-[480px] max-h-[80dvh] flex flex-col rounded-[28px] overflow-hidden"
      >
        <header className="flex items-center gap-2 px-4 pt-4 pb-3 border-b border-white/10">
          <Search className="w-4 h-4 text-[var(--nl-soft)] flex-none" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cliente, booking, lead ou alerta…"
            aria-label="Buscar no app"
            className="flex-1 min-w-0 min-h-[44px] bg-transparent text-[16px] text-[var(--nl-ink)] placeholder:text-[var(--nl-muted)] focus:outline-none"
          />
          <button
            type="button"
            aria-label="Fechar busca"
            onClick={onClose}
            className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--nl-muted)] nl-press"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto nl-scroll-region px-3 py-3 space-y-4">
          {query.trim().length < 2 ? (
            <p className="nl-body-sm text-[var(--nl-muted)] text-center py-6">
              Digite ao menos 2 letras para buscar.
            </p>
          ) : !hasResults ? (
            <p className="nl-body-sm text-[var(--nl-muted)] text-center py-6">
              Nada encontrado para “{query.trim()}”.
            </p>
          ) : (
            <>
              {results.bookings.length ? (
                <section>
                  <h3 className="nl-label uppercase tracking-wider text-[var(--nl-muted)] px-1 pb-1.5">
                    Reservas
                  </h3>
                  {results.bookings.map((b) => (
                    <button
                      key={b.key}
                      type="button"
                      onClick={() => onPickBooking(b.key, b.day)}
                      className="w-full text-left rounded-2xl px-3 py-2.5 nl-press"
                    >
                      <span className="nl-title block text-[var(--nl-ink)] break-words">{b.cu}</span>
                      <span className="nl-body-sm block text-[var(--nl-muted)]">
                        #{b.id} · {b.cleaners}
                      </span>
                    </button>
                  ))}
                </section>
              ) : null}

              {results.leads.length ? (
                <section>
                  <h3 className="nl-label uppercase tracking-wider text-[var(--nl-muted)] px-1 pb-1.5">
                    Leads
                  </h3>
                  {results.leads.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => onPickLead(l.id)}
                      className="w-full text-left rounded-2xl px-3 py-2.5 nl-press"
                    >
                      <span className="nl-title block text-[var(--nl-ink)] break-words">{l.cu}</span>
                      <span className="nl-body-sm block text-[var(--nl-muted)]">
                        {l.who}
                        {l.ph ? ` · ${l.ph}` : ""}
                      </span>
                    </button>
                  ))}
                </section>
              ) : null}

              {results.alerts.length ? (
                <section>
                  <h3 className="nl-label uppercase tracking-wider text-[var(--nl-muted)] px-1 pb-1.5">
                    Alertas
                  </h3>
                  {results.alerts.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={onPickAlert}
                      className="w-full text-left rounded-2xl px-3 py-2.5 nl-press"
                    >
                      <span className="nl-title block text-[var(--nl-ink)] break-words">{a.title}</span>
                      <span className="nl-body-sm block text-[var(--nl-muted)] line-clamp-1">{a.detail}</span>
                    </button>
                  ))}
                </section>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
