"use client";

import React, { useMemo, useState } from "react";
import { AlertCircle, CalendarRange, Sparkles, UserCheck } from "lucide-react";
import { getWeekDayKeys, parseUsdAmount } from "@/lib/north-live/insights-engine";
import {
  STATUS_META,
  computeCleaningStatus,
  isBookingVisible,
} from "@/lib/north-live/schedule-engine";
import {
  addDays,
  etParts,
  formatTime,
  parseDayKey,
  shortDate,
  weekdayShort,
} from "@/lib/north-live/time";
import type {
  ScheduledBooking,
  StatusEvent,
} from "@/lib/north-live/types";

interface WeekOverviewViewProps {
  role: "admin" | "team";
  bookingsByKey: Record<string, ScheduledBooking>;
  events: StatusEvent[];
  teams: Record<string, string>;
  hiddenBookings: Record<string, 1 | -1>;
  nowMs: number;
  onSelectDay: (dayKey: string) => void;
}

const formatUsd = (val: number) =>
  "$" +
  val.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });

export function WeekOverviewView({
  role,
  bookingsByKey,
  events,
  teams,
  hiddenBookings,
  nowMs,
  onSelectDay,
}: WeekOverviewViewProps) {
  const isAdmin = role === "admin";
  const [rangeMode, setRangeMode] = useState<"calendar" | "rolling">("calendar");
  const today = etParts(nowMs);

  const dayKeys = useMemo(() => {
    if (rangeMode === "rolling") {
      return Array.from({ length: 7 }, (_, i) => addDays(today, i).key);
    }
    return getWeekDayKeys(today.key);
  }, [rangeMode, today]);

  const { daySummaries, weekTotalJobs, weekTotalRevenue, weekUnassigned } =
    useMemo(() => {
      const all = Object.values(bookingsByKey);
      let totalJobs = 0;
      let totalRev = 0;
      let totalUnas = 0;

      const summaries = dayKeys.map((dayKey) => {
        const rows = all
          .filter(
            (b) => b.day === dayKey && isBookingVisible(b, hiddenBookings, nowMs),
          )
          .sort(
            (a, b) =>
              (a.st ?? 9999) - (b.st ?? 9999) ||
              String(a.cu).localeCompare(String(b.cu)),
          )
          .map((o) => ({
            o,
            s: computeCleaningStatus(o, events, today, nowMs),
          }));

        let dayRev = 0;
        let dayUnas = 0;
        for (const { o, s } of rows) {
          dayRev += parseUsdAmount(o.to);
          if (o.unas || (s.ps.length === 0 && (!o.pr || o.pr.length === 0))) {
            dayUnas++;
          }
        }
        totalJobs += rows.length;
        totalRev += dayRev;
        totalUnas += dayUnas;

        return { dayKey, rows, dayRev, dayUnas };
      });

      return {
        daySummaries: summaries,
        weekTotalJobs: totalJobs,
        weekTotalRevenue: totalRev,
        weekUnassigned: totalUnas,
      };
    }, [bookingsByKey, dayKeys, events, hiddenBookings, nowMs, today]);

  return (
    <div className="space-y-3.5">
      <div className="flex items-start justify-between gap-2 max-[399px]:flex-col">
        <div>
          <h2 className="text-xl font-bold tracking-tight max-[399px]:whitespace-nowrap">
            Visão da Semana
          </h2>
          <p className="text-xs text-[var(--nl-muted)] mt-0.5">
            Todos os agendamentos confirmados, recorrências e adiamentos da semana.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] p-0.5 flex-none">
          <button
            type="button"
            onClick={() => setRangeMode("calendar")}
            className={`min-h-[44px] px-3 rounded-lg text-[11px] font-bold nl-tap ${
              rangeMode === "calendar"
                ? "bg-[#0A2E3C] text-white dark:bg-[#0EC0E0] dark:text-[#06212C]"
                : "text-[var(--nl-muted)]"
            }`}
          >
            Seg–Dom
          </button>
          <button
            type="button"
            onClick={() => setRangeMode("rolling")}
            className={`min-h-[44px] px-3 rounded-lg text-[11px] font-bold nl-tap ${
              rangeMode === "rolling"
                ? "bg-[#0A2E3C] text-white dark:bg-[#0EC0E0] dark:text-[#06212C]"
                : "text-[var(--nl-muted)]"
            }`}
          >
            Próx. 7d
          </button>
        </div>
      </div>

      {/* Week Hero KPI */}
      <div className="rounded-2xl bg-[#0A2E3C] text-white p-4 shadow-md border border-[#1D6480]/50">
        <div className="grid grid-cols-2 min-[400px]:grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-white/5 px-2 py-2.5">
            <span className="block text-[11px] text-[#B3C8D1]">Limpezas</span>
            <b className="block text-xl font-extrabold tabular-nums mt-0.5 text-[#0EC0E0]">
              {weekTotalJobs}
            </b>
          </div>
          {isAdmin ? (
            <div className="rounded-xl bg-white/5 px-2 py-2.5">
              <span className="block text-[11px] text-[#B3C8D1]">Previsão</span>
              <b className="block text-xl font-extrabold tabular-nums mt-0.5">
                {formatUsd(weekTotalRevenue)}
              </b>
            </div>
          ) : (
            <div className="rounded-xl bg-white/5 px-2 py-2.5">
              <span className="block text-[11px] text-[#B3C8D1]">Dias ativos</span>
              <b className="block text-xl font-extrabold tabular-nums mt-0.5">
                {daySummaries.filter((d) => d.rows.length > 0).length}
              </b>
            </div>
          )}
          <div className="rounded-xl bg-white/5 px-2 py-2.5 col-span-2 min-[400px]:col-span-1">
            <span className="block text-[11px] text-[#B3C8D1]">Sem cleaner</span>
            <b
              className={`block text-xl font-extrabold tabular-nums mt-0.5 ${
                weekUnassigned > 0 ? "text-[#F3C35B]" : "text-[#46D3EC]"
              }`}
            >
              {weekUnassigned}
            </b>
          </div>
        </div>
      </div>

      {/* Day by day board */}
      <div className="space-y-2.5">
        {daySummaries.map(({ dayKey, rows, dayRev, dayUnas }) => {
          const isToday = dayKey === today.key;
          const parts = parseDayKey(dayKey);
          const title = `${isToday ? "Hoje · " : ""}${weekdayShort(parts).replace(/^./, (c) => c.toUpperCase())} ${shortDate(dayKey)}`;

          return (
            <section
              key={dayKey}
              className={`rounded-2xl border bg-[var(--nl-surface)] overflow-hidden ${
                isToday
                  ? "border-[#0EC0E0]/60 shadow-sm"
                  : "border-[var(--nl-border)]"
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectDay(dayKey)}
                className="w-full min-h-[44px] px-3.5 py-2.5 bg-[var(--nl-surface-muted)]/60 border-b border-[var(--nl-border)] flex items-center justify-between gap-2 text-left nl-tap"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <CalendarRange
                    className={`w-4 h-4 flex-none ${
                      isToday ? "text-[#0A7A92] dark:text-[#0EC0E0]" : "text-[var(--nl-muted)]"
                    }`}
                    aria-hidden="true"
                  />
                  <span className="text-sm font-bold truncate">{title}</span>
                  {dayUnas > 0 ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#E2701A]/15 text-[#E2701A] text-[10.5px] font-bold">
                      <AlertCircle className="w-3 h-3" />
                      {dayUnas}
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-2 flex-none">
                  {isAdmin && dayRev > 0 ? (
                    <span className="text-xs font-bold text-[#1F9D5A] tabular-nums">
                      {formatUsd(dayRev)}
                    </span>
                  ) : null}
                  <span className="px-2 py-0.5 rounded-full bg-[#0A2E3C] text-white dark:bg-[#0EC0E0] dark:text-[#06212C] text-[11px] font-extrabold tabular-nums">
                    {rows.length}
                  </span>
                </div>
              </button>

              {rows.length === 0 ? (
                <p className="px-3.5 py-2.5 text-xs text-[var(--nl-muted)]">
                  Sem limpezas registradas para este dia.
                </p>
              ) : (
                <div className="divide-y divide-[var(--nl-border)]/70">
                  {rows.map(({ o, s }) => {
                    const meta = STATUS_META[s.st];
                    const cleaners =
                      s.ps.length > 0
                        ? s.ps.map((p) => teams[p.w] || p.w)
                        : o.pr && o.pr.length > 0
                          ? o.pr.map((n) => teams[n] || n)
                          : [];
                    const unassigned = Boolean(o.unas || cleaners.length === 0);

                    return (
                      <button
                        key={o.k}
                        type="button"
                        onClick={() => onSelectDay(dayKey)}
                        className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-[var(--nl-surface-muted)]/50 nl-tap max-[399px]:grid max-[399px]:grid-cols-[8px_auto_minmax(0,1fr)] max-[399px]:gap-x-2 max-[399px]:gap-y-1"
                      >
                        <span
                          style={{ backgroundColor: meta.hex }}
                          className="w-2 h-2 rounded-full flex-none max-[399px]:col-start-1 max-[399px]:row-start-1"
                        />
                        <span className="text-xs font-extrabold tabular-nums whitespace-nowrap w-[58px] flex-none max-[399px]:col-start-2 max-[399px]:row-start-1">
                          {formatTime(o.st)}
                        </span>
                        <div className="nl-week-identity min-w-0 max-[399px]:col-span-3 max-[399px]:row-start-2">
                          <div className="text-[13px] font-bold leading-snug flex items-start gap-1">
                            <span className="min-w-0 break-words">
                              {o.cu || `Booking #${o.id}`}
                            </span>
                            {o.rec ? (
                              <Sparkles
                                className="w-3 h-3 text-[#0EC0E0] flex-none"
                                aria-label="Recorrente"
                              />
                            ) : null}
                          </div>
                          <div className="text-[11px] text-[var(--nl-muted)] flex items-center gap-1">
                            {unassigned ? (
                              <span className="text-[#E2701A] font-semibold min-w-0 break-words">
                                Sem cleaner atribuída
                              </span>
                            ) : (
                              <>
                                <UserCheck className="w-3 h-3 flex-none" />
                                <span className="min-w-0 break-words">
                                  {cleaners.join(", ")}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {isAdmin && o.to ? (
                          <span className="text-xs font-bold tabular-nums text-[var(--nl-ink)] flex-none max-[399px]:col-start-3 max-[399px]:row-start-1">
                            {o.to}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
