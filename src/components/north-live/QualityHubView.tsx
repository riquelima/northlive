"use client";

import React, { useMemo, useState } from "react";
import { Award, CheckCircle2, Mail, Star, Target, Trophy } from "lucide-react";
import { computeSatisfactionRanking } from "@/lib/north-live/insights-engine";
import { relativeWhen } from "@/lib/north-live/time";
import type {
  AlertItem,
  LeadStatus,
  ParsedMessage,
  ScheduledBooking,
  StatusEvent,
} from "@/lib/north-live/types";
import { ReviewsView } from "./ReviewsView";

interface QualityHubViewProps {
  alerts: AlertItem[];
  events: StatusEvent[];
  bookingsByKey: Record<string, ScheduledBooking>;
  teams: Record<string, string>;
  leads: ParsedMessage[];
  leadStatuses: Record<string, LeadStatus>;
  onUpdateLeadStatus: (leadId: string, status: LeadStatus) => Promise<void>;
  nowMs: number;
}

type QualitySubTab = "ranking" | "reviews" | "leads";

const LEAD_STATUS_META: Record<
  LeadStatus,
  { label: string; color: string; bg: string }
> = {
  new: { label: "Novo", color: "#0EC0E0", bg: "bg-[#0EC0E0]/15 text-[#086A80] dark:text-[#46D3EC]" },
  contacted: { label: "Respondido", color: "#C99700", bg: "bg-[#C99700]/15 text-[#946B00] dark:text-[#F3C35B]" },
  won: { label: "Fechou", color: "#1F9D5A", bg: "bg-[#1F9D5A]/15 text-[#1F9D5A] dark:text-[#5EE89D]" },
  lost: { label: "Perdido", color: "#64748B", bg: "bg-[#64748B]/15 text-[var(--nl-muted)]" },
};

export function QualityHubView({
  alerts,
  events,
  bookingsByKey,
  teams,
  leads,
  leadStatuses,
  onUpdateLeadStatus,
  nowMs,
}: QualityHubViewProps) {
  const [subTab, setSubTab] = useState<QualitySubTab>("ranking");
  const [leadFilter, setLeadFilter] = useState<"all" | LeadStatus>("all");

  const ranking = useMemo(
    () =>
      computeSatisfactionRanking(
        events,
        alerts,
        bookingsByKey,
        teams,
        nowMs,
      ),
    [alerts, bookingsByKey, events, nowMs, teams],
  );

  const newLeadsCount = useMemo(
    () => leads.filter((l) => (leadStatuses[l.id] || "new") === "new").length,
    [leadStatuses, leads],
  );

  const visibleLeads = useMemo(
    () =>
      leads.filter((l) => {
        const st = leadStatuses[l.id] || "new";
        return leadFilter === "all" || st === leadFilter;
      }),
    [leadFilter, leadStatuses, leads],
  );

  return (
    <div className="space-y-3.5">
      {/* Sub-navigation Pills */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[var(--nl-surface)] border border-[var(--nl-border)]">
        <button
          type="button"
          onClick={() => setSubTab("ranking")}
          className={`min-h-[38px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 nl-tap ${
            subTab === "ranking"
              ? "bg-[#0A2E3C] text-white dark:bg-[#0EC0E0] dark:text-[#06212C]"
              : "text-[var(--nl-muted)]"
          }`}
        >
          <Trophy className="w-3.5 h-3.5" />
          <span>Ranking</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab("reviews")}
          className={`min-h-[38px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 nl-tap ${
            subTab === "reviews"
              ? "bg-[#0A2E3C] text-white dark:bg-[#0EC0E0] dark:text-[#06212C]"
              : "text-[var(--nl-muted)]"
          }`}
        >
          <Star className="w-3.5 h-3.5" />
          <span>Reviews</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab("leads")}
          className={`min-h-[38px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 nl-tap ${
            subTab === "leads"
              ? "bg-[#0A2E3C] text-white dark:bg-[#0EC0E0] dark:text-[#06212C]"
              : "text-[var(--nl-muted)]"
          }`}
        >
          <Target className="w-3.5 h-3.5" />
          <span>Leads</span>
          {newLeadsCount > 0 ? (
            <span className="px-1.5 py-0.2 rounded-full bg-[#0EC0E0] text-[#06212C] text-[10px] font-extrabold tabular-nums">
              {newLeadsCount}
            </span>
          ) : null}
        </button>
      </div>

      {subTab === "ranking" ? (
        <div className="space-y-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight">
              Ranking de Satisfação & Resposta
            </h2>
            <p className="text-xs text-[var(--nl-muted)] mt-0.5">
              Últimos 35 dias: nota dos clientes, uso de On the Way e pontualidade de chegada.
            </p>
          </div>

          {!ranking.length ? (
            <div className="rounded-2xl border border-[var(--nl-border)] bg-[var(--nl-surface)] p-8 text-center">
              <Award className="w-7 h-7 text-[#0EC0E0] mx-auto mb-2" />
              <p className="text-sm text-[var(--nl-muted)]">
                Ainda não há eventos suficientes para gerar o ranking.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {ranking.map((row, idx) => (
                <div
                  key={row.cleaner}
                  style={{
                    borderLeftColor:
                      idx === 0 ? "#E0A02A" : idx === 1 ? "#0EC0E0" : "#1F9D5A",
                  }}
                  className="rounded-2xl border border-[var(--nl-border)] border-l-[5px] bg-[var(--nl-surface)] p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-[#0A2E3C] text-white dark:bg-[#0EC0E0] dark:text-[#06212C] text-[11px] font-extrabold tabular-nums">
                          #{idx + 1}
                        </span>
                        <h4 className="text-[15.5px] font-bold truncate">
                          {row.teamLabel !== row.cleaner
                            ? `${row.teamLabel} (${row.cleaner})`
                            : row.cleaner}
                        </h4>
                      </div>
                    </div>
                    <div className="text-right flex-none">
                      <b className="text-lg font-extrabold tabular-nums text-[#0A7A92] dark:text-[#46D3EC]">
                        {row.score}
                      </b>
                      <span className="text-[10.5px] text-[var(--nl-muted)] block -mt-1">
                        pts
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                    <div className="rounded-xl bg-[var(--nl-surface-muted)] px-2 py-1.5">
                      <span className="block text-[10px] text-[var(--nl-muted)]">
                        Nota média
                      </span>
                      <b className="text-xs font-bold tabular-nums">
                        {row.avgRating != null
                          ? `⭐ ${row.avgRating.toFixed(1)} (${row.ratingCount})`
                          : "—"}
                      </b>
                    </div>
                    <div className="rounded-xl bg-[var(--nl-surface-muted)] px-2 py-1.5">
                      <span className="block text-[10px] text-[var(--nl-muted)]">
                        On the Way
                      </span>
                      <b className="text-xs font-bold tabular-nums">
                        {row.otwRate != null ? `${row.otwRate}%` : "—"}
                      </b>
                    </div>
                    <div className="rounded-xl bg-[var(--nl-surface-muted)] px-2 py-1.5">
                      <span className="block text-[10px] text-[var(--nl-muted)]">
                        Pontualidade
                      </span>
                      <b className="text-xs font-bold tabular-nums">
                        {row.onTimeCount + row.lateCount > 0
                          ? `${Math.round(
                              (row.onTimeCount /
                                (row.onTimeCount + row.lateCount)) *
                                100,
                            )}%`
                          : "—"}
                      </b>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {subTab === "reviews" ? (
        <ReviewsView alerts={alerts} nowMs={nowMs} />
      ) : null}

      {subTab === "leads" ? (
        <div className="space-y-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Painel de Leads</h2>
            <p className="text-xs text-[var(--nl-muted)] mt-0.5">
              Pedidos do Thumbtack, Google Local Services e Booking Koala sincronizados em tempo real.
            </p>
          </div>

          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {(["all", "new", "contacted", "won", "lost"] as const).map((st) => {
              const active = leadFilter === st;
              const label = st === "all" ? "Todos" : LEAD_STATUS_META[st].label;
              const count =
                st === "all"
                  ? leads.length
                  : leads.filter((l) => (leadStatuses[l.id] || "new") === st)
                      .length;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setLeadFilter(st)}
                  className={`flex-none min-h-[34px] px-3 rounded-full text-xs font-semibold border nl-tap ${
                    active
                      ? "bg-[#0A2E3C] text-white border-[#0A2E3C] dark:bg-[#0EC0E0] dark:text-[#06212C] dark:border-[#0EC0E0]"
                      : "bg-[var(--nl-surface)] border-[var(--nl-border)] text-[var(--nl-ink)]"
                  }`}
                >
                  {label} {count}
                </button>
              );
            })}
          </div>

          {!visibleLeads.length ? (
            <div className="rounded-2xl border border-[var(--nl-border)] bg-[var(--nl-surface)] p-8 text-center">
              <CheckCircle2 className="w-7 h-7 text-[#0EC0E0] mx-auto mb-2" />
              <p className="text-sm text-[var(--nl-muted)]">
                Nenhum lead nesta etapa nos últimos 35 dias.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {visibleLeads.map((lead) => {
                const status = leadStatuses[lead.id] || "new";
                const meta = LEAD_STATUS_META[status];
                return (
                  <div
                    key={lead.id}
                    style={{ borderLeftColor: meta.color }}
                    className="rounded-2xl border border-[var(--nl-border)] border-l-[5px] bg-[var(--nl-surface)] p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-[#0A7A92] dark:text-[#46D3EC]">
                          {lead.who || "Lead"}
                        </span>
                        <h4 className="text-[15.5px] font-bold leading-snug break-words">
                          {lead.cu || lead.s}
                        </h4>
                      </div>
                      <time className="text-xs text-[var(--nl-muted)] tabular-nums whitespace-nowrap">
                        {relativeWhen(lead.t, nowMs)}
                      </time>
                    </div>

                    {lead.d ? (
                      <p className="text-xs text-[var(--nl-muted)] leading-relaxed break-words">
                        {lead.d}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap gap-1">
                        {(["new", "contacted", "won", "lost"] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => void onUpdateLeadStatus(lead.id, st)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold nl-tap ${
                              status === st
                                ? LEAD_STATUS_META[st].bg + " ring-1 ring-current"
                                : "bg-[var(--nl-surface-muted)] text-[var(--nl-muted)]"
                            }`}
                          >
                            {LEAD_STATUS_META[st].label}
                          </button>
                        ))}
                      </div>

                      <a
                        href={`https://mail.google.com/mail/u/0/#all/${encodeURIComponent(lead.id)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A7A92] dark:text-[#46D3EC]"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        Ver e-mail
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
