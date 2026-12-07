"use client";

import React, { useMemo } from "react";
import { ExternalLink, Mail, Star } from "lucide-react";
import { ALERT_KIND_META } from "@/lib/north-live/schedule-engine";
import { relativeWhen } from "@/lib/north-live/time";
import type { AlertItem } from "@/lib/north-live/types";

interface ReviewsViewProps {
  alerts: AlertItem[];
  nowMs: number;
}

export function ReviewsView({ alerts, nowMs }: ReviewsViewProps) {
  const reviews = useMemo(() => {
    const cutoff = nowMs - 7 * 86_400_000;
    return alerts
      .filter((a) => ALERT_KIND_META[a.k]?.tab === "r" && a.t > cutoff)
      .sort((a, b) => b.t - a.t);
  }, [alerts, nowMs]);

  const { average, ratedCount } = useMemo(() => {
    const rated = reviews.filter((r) => r.rt != null);
    if (!rated.length) return { average: null, ratedCount: 0 };
    const sum = rated.reduce((acc, r) => acc + (r.rt || 0), 0);
    return { average: sum / rated.length, ratedCount: rated.length };
  }, [reviews]);

  return (
    <div className="space-y-3.5">
      <div>
        <h2 className="text-xl font-bold tracking-tight">
          {average != null
            ? `Reviews · média ${average.toFixed(1)} em ${ratedCount}`
            : "Reviews"}
        </h2>
        <p className="text-xs text-[var(--nl-muted)] mt-0.5">
          Últimos 7 dias de avaliações e notas dos clientes.
        </p>
      </div>

      {!reviews.length ? (
        <div className="rounded-2xl border border-[var(--nl-border)] bg-[var(--nl-surface)] p-8 text-center">
          <p className="text-sm text-[var(--nl-muted)]">
            Nenhum review nos últimos 7 dias.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {reviews.map((rev) => {
            const meta = ALERT_KIND_META[rev.k] || {
              label: "Review",
              tab: "r" as const,
              hex: "#C99700",
            };
            const title = [rev.cu, rev.w ? `→ ${rev.w}` : ""]
              .filter(Boolean)
              .join(" ") || (rev.b ? `Booking #${rev.b}` : meta.label);
            const stars = Math.max(0, Math.min(5, Math.round(rev.rt ?? 0)));

            return (
              <div
                key={rev.id}
                style={{ borderLeftColor: meta.hex }}
                className="rounded-2xl border border-[var(--nl-border)] border-l-[5px] bg-[var(--nl-surface)] p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span
                      style={{ color: meta.hex }}
                      className="block text-xs font-bold uppercase tracking-wide"
                    >
                      {meta.label}
                    </span>
                    <h4 className="text-[15.5px] font-bold leading-snug break-words">
                      {title}
                    </h4>
                  </div>
                  <time className="text-xs text-[var(--nl-muted)] tabular-nums whitespace-nowrap">
                    {relativeWhen(rev.t, nowMs)}
                  </time>
                </div>

                {rev.rt != null ? (
                  <div className="flex items-center gap-1.5">
                    <div className="flex items-center gap-0.5" aria-hidden="true">
                      {[1, 2, 3, 4, 5].map((i) => (
                        <Star
                          key={i}
                          className={`w-4 h-4 ${
                            i <= stars
                              ? "fill-[#E0A02A] text-[#E0A02A]"
                              : "text-[var(--nl-border)]"
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-sm font-bold tabular-nums">
                      {rev.rt}/5
                    </span>
                  </div>
                ) : null}

                {rev.d ? (
                  <p className="text-[13.5px] text-[var(--nl-muted)] leading-relaxed break-words">
                    {rev.d}
                  </p>
                ) : null}

                <div className="flex flex-wrap gap-3 pt-1 text-xs font-semibold">
                  <a
                    href={`https://mail.google.com/mail/u/0/#all/${encodeURIComponent(rev.id)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 min-h-[34px] text-[#0A7A92] dark:text-[#46D3EC]"
                  >
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    Ver e-mail
                  </a>
                  {rev.b ? (
                    <a
                      href={`https://northcleaning.bookingkoala.com/admin/booking/reschedule/1/1/${encodeURIComponent(rev.b)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 min-h-[34px] text-[#0A7A92] dark:text-[#46D3EC]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      Booking #{rev.b}
                    </a>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
