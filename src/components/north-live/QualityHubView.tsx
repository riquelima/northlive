"use client";

import React, { useMemo, useState } from "react";
import { Award, Star, Trophy } from "./fa-icons";
import { computeSatisfactionRanking } from "@/lib/north-live/insights-engine";
import type { AlertItem, ScheduledBooking, StatusEvent } from "@/lib/north-live/types";
import { GlassHero, ScreenTitle, Segmented } from "./MobileUI";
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
    () => computeSatisfactionRanking(events, alerts, bookingsByKey, teams, nowMs),
    [alerts, bookingsByKey, events, nowMs, teams],
  );

  const { averageRating, ratedCount, lowCount } = useMemo(() => {
    let sum = 0;
    let count = 0;
    let low = 0;
    for (const row of ranking) {
      if (row.avgRating != null && row.ratingCount > 0) {
        sum += row.avgRating * row.ratingCount;
        count += row.ratingCount;
      }
      low += row.lowRatingCount;
    }
    return {
      averageRating: count > 0 ? sum / count : null,
      ratedCount: count,
      lowCount: low,
    };
  }, [ranking]);

  return (
    <div className="flex flex-col gap-4">
      <ScreenTitle title="Qualidade" meta="Cleaners & Notas" />

      <GlassHero className="flex-row items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="nl-label uppercase tracking-wider text-[var(--nl-soft)]">
            Média geral · 35 dias
          </p>
          <p className="nl-display tabular-nums mt-1 text-[var(--nl-ink)]">
            {averageRating != null ? `${averageRating.toFixed(2)} ★` : "— ★"}
          </p>
        </div>
        <div className="text-right flex-none">
          <p className="nl-title text-[var(--nl-bright)] tabular-nums">
            {ratingCountLabel(ratedCount)}
          </p>
          <p className="nl-body-sm text-[var(--nl-muted)]">
            {lowCount > 0 ? `${lowCount} notas baixas` : "0 notas baixas"}
          </p>
        </div>
      </GlassHero>

      <Segmented
        options={[
          { id: "ranking" as const, label: "Ranking" },
          { id: "reviews" as const, label: "Reviews" },
        ]}
        value={subTab}
        onChange={setSubTab}
        ariaLabel="Ver ranking ou reviews"
        className="grid-cols-2"
      />

      {subTab === "ranking" ? (
        <div className="flex flex-col gap-2.5">
          {!ranking.length ? (
            <div className="nl-card p-8 text-center">
              <Award className="w-7 h-7 text-[var(--nl-primary)] mx-auto mb-2" />
              <p className="nl-body-sm text-[var(--nl-muted)]">
                Ainda não há eventos suficientes para gerar o ranking.
              </p>
            </div>
          ) : (
            ranking.map((row, idx) => {
              const highRating = row.avgRating != null && row.avgRating >= 4.8;
              return (
                <article
                  key={row.cleaner}
                  className="nl-card p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex flex-col gap-0.5">
                    <h2 className="nl-title text-[var(--nl-ink)] break-words flex items-center gap-1.5">
                      {idx === 0 ? (
                        <Trophy className="w-3.5 h-3.5 text-[#e0a02a] flex-none" aria-hidden="true" />
                      ) : null}
                      {row.teamLabel !== row.cleaner
                        ? `${row.teamLabel} (${row.cleaner})`
                        : row.cleaner}
                    </h2>
                    <p className="nl-body-sm text-[var(--nl-muted)] break-words">
                      {row.completedCount} concluídas
                      {row.otwRate != null
                        ? ` · ${row.otwRate}% On the Way`
                        : " · sem On the Way registrado"}
                      {row.lateCount > 0 ? ` · ${row.lateCount} atrasos` : ""}
                    </p>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full nl-label tabular-nums whitespace-nowrap ${
                      highRating
                        ? "bg-[#1f9d5a] text-[#232323]"
                        : "bg-[var(--nl-fill)]/20 border border-[var(--nl-primary)]/40 text-[var(--nl-bright)]"
                    }`}
                  >
                    {row.avgRating != null
                      ? `${row.avgRating.toFixed(1)} ★`
                      : `${row.score} pts`}
                  </span>
                </article>
              );
            })
          )}
        </div>
      ) : null}

      {subTab === "reviews" ? (
        <ReviewsView alerts={alerts} nowMs={nowMs} />
      ) : null}
    </div>
  );
}

function ratingCountLabel(count: number): string {
  if (count === 1) return "1 avaliação";
  return `${count} avaliações`;
}
