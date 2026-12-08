"use client";

import React, { useMemo, useState } from "react";
import { Award, Star, Trophy } from "lucide-react";
import { computeSatisfactionRanking } from "@/lib/north-live/insights-engine";
import type {
  AlertItem,
  ScheduledBooking,
  StatusEvent,
} from "@/lib/north-live/types";
import { ReviewsView } from "./ReviewsView";

interface QualityHubViewProps {
  alerts: AlertItem[];
  events: StatusEvent[];
  bookingsByKey: Record<string, ScheduledBooking>;
  teams: Record<string, string>;
  nowMs: number;
}

type QualitySubTab = "ranking" | "reviews";

export function QualityHubView({
  alerts,
  events,
  bookingsByKey,
  teams,
  nowMs,
}: QualityHubViewProps) {
  const [subTab, setSubTab] = useState<QualitySubTab>("ranking");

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

  return (
    <div className="space-y-3.5">
      {/* Sub-navigation Pills */}
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[var(--nl-surface)] border border-[var(--nl-border)]">
        <button
          type="button"
          onClick={() => setSubTab("ranking")}
          className={`min-h-[44px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 nl-tap ${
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
          className={`min-h-[44px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 nl-tap ${
            subTab === "reviews"
              ? "bg-[#0A2E3C] text-white dark:bg-[#0EC0E0] dark:text-[#06212C]"
              : "text-[var(--nl-muted)]"
          }`}
        >
          <Star className="w-3.5 h-3.5" />
          <span>Reviews</span>
        </button>
      </div>

      {subTab === "ranking" ? (
        <div className="space-y-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight max-[399px]:text-lg">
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
                         <h4 className="min-w-0 text-[15.5px] font-bold leading-snug break-words">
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

                  <div className="grid grid-cols-2 min-[400px]:grid-cols-3 gap-2 pt-1 text-center">
                    <div className="rounded-xl bg-[var(--nl-surface-muted)] px-2 py-1.5">
                      <span className="block text-[10px] text-[var(--nl-muted)]">
                        Nota média
                      </span>
                      <b className="text-xs font-bold tabular-nums">
                        {row.avgRating != null
                          ? (
                            <span className="inline-flex items-center gap-0.5">
                              <Star
                                className="w-3 h-3 fill-[#E0A02A] text-[#E0A02A]"
                                aria-hidden="true"
                              />
                              {row.avgRating.toFixed(1)} ({row.ratingCount})
                            </span>
                          )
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
                    <div className="rounded-xl bg-[var(--nl-surface-muted)] px-2 py-1.5 col-span-2 min-[400px]:col-span-1">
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
    </div>
  );
}
