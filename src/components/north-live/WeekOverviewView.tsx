"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Sparkles } from "./fa-icons";
import { getWeekDayKeys, parseUsdAmount } from "@/lib/north-live/insights-engine";
import { computeCleaningStatus, isBookingVisible } from "@/lib/north-live/schedule-engine";
import {
  addDays,
  etParts,
  formatTime,
  parseDayKey,
  shortDate,
  weekdayShort,
} from "@/lib/north-live/time";
import type { ScheduledBooking, StatusEvent } from "@/lib/north-live/types";
import { GlassHero, ScreenTitle } from "./MobileUI";

interface WeekOverviewViewProps {
  role: "admin" | "team";
  bookingsByKey: Record<string, ScheduledBooking>;
  events: StatusEvent[];
  teams: Record<string, string>;
  hiddenBookings: Record<string, 1 | -1>;
  nowMs: number;
  onSelectDay: (dayKey: string) => void;
  selectedDay?: string;
}

const MONTHS_PT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

const formatUsd = (val: number) =>
  "$" +
  val.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

function rangeLabel(dayKeys: string[]): string {
  if (!dayKeys.length) return "";
  const first = parseDayKey(dayKeys[0]);
  const last = parseDayKey(dayKeys[dayKeys.length - 1]);
  if (first.m === last.m) {
    return `${String(first.d).padStart(2, "0")} – ${String(last.d).padStart(2, "0")} ${MONTHS_PT[last.m - 1]}`;
  }
  return `${String(first.d).padStart(2, "0")} ${MONTHS_PT[first.m - 1]} – ${String(last.d).padStart(2, "0")} ${MONTHS_PT[last.m - 1]}`;
}

export function WeekOverviewView({
  role,
  bookingsByKey,
  events,
  teams,
  hiddenBookings,
  nowMs,
  onSelectDay,
  selectedDay,
}: WeekOverviewViewProps) {
  const isAdmin = role === "admin";
  const today = etParts(nowMs);
  const [activeDay, setActiveDay] = useState(today.key);
  const stripRef = useRef<HTMLDivElement | null>(null);

  const dayKeys = useMemo(() => getWeekDayKeys(today.key), [today.key]);

  // Six weeks starting this Monday, so the strip can be swiped far ahead.
  const stripKeys = useMemo(() => {
    const monday = parseDayKey(dayKeys[0]);
    return Array.from({ length: 42 }, (_, i) => addDays(monday, i).key);
  }, [dayKeys]);

  useEffect(() => {
    if (!stripKeys.includes(activeDay)) setActiveDay(today.key);
  }, [activeDay, stripKeys, today.key]);

  const stripCenteredRef = useRef(false);
  useEffect(() => {
    if (stripCenteredRef.current) return;
    stripCenteredRef.current = true;
    const strip = stripRef.current;
    const chip = strip?.querySelector<HTMLElement>(
      `[data-day="${today.key}"]`,
    );
    if (strip && chip) {
      strip.scrollLeft =
        chip.offsetLeft - strip.clientWidth / 2 + chip.offsetWidth / 2;
    }
  }, [today.key]);

  function centerChip(dayKey: string) {
    const strip = stripRef.current;
    const chip = strip?.querySelector<HTMLElement>(`[data-day="${dayKey}"]`);
    if (strip && chip) {
      strip.scrollTo({
        left: chip.offsetLeft - strip.clientWidth / 2 + chip.offsetWidth / 2,
        behavior: "smooth",
      });
    }
  }

  // Keep the strip in sync when the day changes from the Agenda pager.
  useEffect(() => {
    if (selectedDay && selectedDay !== activeDay && stripKeys.includes(selectedDay)) {
      setActiveDay(selectedDay);
      centerChip(selectedDay);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDay]);

  function pickDay(dayKey: string) {
    setActiveDay(dayKey);
    const strip = stripRef.current;
    const chip = strip?.querySelector<HTMLElement>(`[data-day="${dayKey}"]`);
    if (strip && chip) {
      strip.scrollTo({
        left: chip.offsetLeft - strip.clientWidth / 2 + chip.offsetWidth / 2,
        behavior: "smooth",
      });
    }
  }

  const { daySummaries, weekTotalJobs, weekTotalRevenue, weekUnassigned } =
    useMemo(() => {
      const all = Object.values(bookingsByKey);
      let totalJobs = 0;
      let totalRev = 0;
      let totalUnas = 0;

      const summaries = stripKeys.map((dayKey) => {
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
        if (dayKeys.includes(dayKey)) {
          totalJobs += rows.length;
          totalRev += dayRev;
          totalUnas += dayUnas;
        }

        return { dayKey, rows, dayRev, dayUnas };
      });

      return {
        daySummaries: summaries,
        weekTotalJobs: totalJobs,
        weekTotalRevenue: totalRev,
        weekUnassigned: totalUnas,
      };
    }, [bookingsByKey, dayKeys, events, hiddenBookings, nowMs, stripKeys, today]);

  const activeDays = daySummaries.filter(
    (d) => dayKeys.includes(d.dayKey) && d.rows.length > 0,
  ).length;

  return (
    <div className="flex flex-col gap-4">
      <ScreenTitle title="Semana" meta={rangeLabel(dayKeys)} />

      {/* Weekly overview */}
      <GlassHero className="flex-row items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="nl-label uppercase tracking-wider text-[var(--nl-soft)]">
            Volume da semana
          </p>
          <p className="nl-display tabular-nums mt-1 text-[var(--nl-ink)]">
            {isAdmin ? formatUsd(weekTotalRevenue) : weekTotalJobs}
          </p>
        </div>
        <div className="text-right flex-none">
          <p className="nl-title text-[var(--nl-bright)] tabular-nums">
            {weekTotalJobs} serviços
          </p>
          <p className="nl-body-sm text-[var(--nl-muted)]">
            {isAdmin ? `${weekUnassigned} sem cleaner` : `${activeDays} dias ativos`}
          </p>
        </div>
      </GlassHero>

      {/* Swipeable strip: six weeks from this Monday */}
      <div
        ref={stripRef}
        style={{ touchAction: "pan-x pan-y" }}
        className="nl-no-scrollbar flex gap-1.5 p-1.5 rounded-[22px] bg-[var(--nl-surface-muted)]/70 border border-[var(--nl-outline)]/40 overflow-x-auto overscroll-x-contain"
        role="group"
        aria-label="Dias da semana"
      >
        {stripKeys.map((dayKey) => {
          const parts = parseDayKey(dayKey);
          const active = dayKey === activeDay;
          const summary = daySummaries.find((d) => d.dayKey === dayKey);
          return (
            <button
              key={dayKey}
              type="button"
              data-day={dayKey}
              aria-pressed={active}
              aria-label={`Ver ${shortDate(dayKey)}`}
              onClick={() => pickDay(dayKey)}
              className={`flex-none w-[52px] min-h-[52px] flex flex-col items-center justify-center rounded-[14px] nl-press ${
                active
                  ? "bg-gradient-to-b from-[var(--nl-fill-soft)] to-[var(--nl-fill)] text-[var(--nl-ink)] shadow-sm"
                  : "text-[var(--nl-ink)]"
              }`}
            >
              <span className="nl-label">
                {weekdayShort(parts)[0].toUpperCase()}
              </span>
              <span className="nl-title tabular-nums">{parts.d}</span>
              {summary && summary.rows.length > 0 ? (
                <span
                  className={`w-1 h-1 rounded-full ${
                    active ? "bg-[var(--nl-bg)]/70" : "bg-[var(--nl-bright)]"
                  }`}
                />
              ) : (
                <span className="w-1 h-1" />
              )}
            </button>
          );
        })}
      </div>

      {/* Selected day */}
      <section className="flex flex-col gap-3" aria-label="Dia selecionado">
        {daySummaries.filter((d) => d.dayKey === activeDay).map(({ dayKey, rows, dayRev, dayUnas }) => {
          const isToday = dayKey === today.key;
          const parts = parseDayKey(dayKey);
          const title = `${isToday ? "Hoje · " : ""}${weekdayShort(parts).replace(
            /^./,
            (c) => c.toUpperCase(),
          )} · ${String(parts.d).padStart(2, "0")} ${MONTHS_PT[parts.m - 1]}`;

          return (
            <article key={dayKey} className="nl-card p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3 text-left">
                <div className="min-w-0">
                  <h2 className="nl-headline text-[var(--nl-ink)] truncate">
                    {title}
                  </h2>
                  <p className="nl-body-sm text-[var(--nl-muted)]">
                    {rows.length} {rows.length === 1 ? "reserva" : "reservas"}
                    {dayUnas > 0 ? ` · ${dayUnas} sem profissional` : " · todas atribuídas"}
                  </p>
                </div>
                {isAdmin && dayRev > 0 ? (
                  <span className="nl-title text-[var(--nl-bright)] tabular-nums whitespace-nowrap">
                    {formatUsd(dayRev)}
                  </span>
                ) : (
                  <span className="nl-label px-2 py-0.5 rounded-full bg-[var(--nl-fill)]/15 text-[var(--nl-bright)] tabular-nums">
                    {rows.length}
                  </span>
                )}
              </div>

              {rows.length === 0 ? (
                <p className="nl-body-sm text-[var(--nl-muted)] pt-2 border-t border-[var(--nl-border)]/60">
                  Sem limpezas registradas para este dia.
                </p>
              ) : (
                <div className="flex flex-col gap-1.5 pt-2 border-t border-[var(--nl-border)]/60">
                  {rows.map(({ o, s }) => {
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
                        className="flex items-center justify-between gap-2 min-h-[34px] text-left nl-press"
                      >
                        <span className="nl-body-sm text-[var(--nl-ink)] min-w-0 truncate">
                          <span className="tabular-nums text-[var(--nl-muted)]">
                            {formatTime(o.st)} ·{" "}
                          </span>
                          {o.cu || `Booking #${o.id}`}
                          {o.rec ? (
                            <Sparkles
                              className="inline w-3 h-3 ml-1 text-[var(--nl-primary)]"
                              aria-label="Recorrente"
                            />
                          ) : null}
                        </span>
                        {unassigned ? (
                          <span className="nl-label px-2 py-0.5 rounded-full bg-[#e2701a] text-[#292929] whitespace-nowrap">
                            Sem cleaner
                          </span>
                        ) : (
                          <span className="nl-label text-[var(--nl-soft)] min-w-0 truncate max-w-[45%] text-right">
                            {cleaners.join(", ")}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => onSelectDay(dayKey)}
                    className="min-h-[40px] mt-1 rounded-full bg-[var(--nl-fill)]/15 border border-[var(--nl-primary)]/40 text-[var(--nl-soft)] nl-label nl-press"
                  >
                    Abrir na Agenda
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </section>
    </div>
  );
}
