"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, Users } from "./fa-icons";
import { getWeekDayKeys } from "@/lib/north-live/insights-engine";
import { etParts, weekdayShort } from "@/lib/north-live/time";
import type { ScheduledBooking, StatusEvent } from "@/lib/north-live/types";
import { GlassHero, ScreenTitle } from "./MobileUI";

interface TeamsViewProps {
  onBack: () => void;
  bookingsByKey: Record<string, ScheduledBooking>;
  events: StatusEvent[];
  teams: Record<string, string>;
  onSaveTeams: (map: Record<string, string>) => Promise<void>;
  nowMs: number;
}

const WEEK_LABELS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export function TeamsView({
  onBack,
  bookingsByKey,
  events,
  teams,
  onSaveTeams,
  nowMs,
}: TeamsViewProps) {
  const cleanerNames = useMemo(() => {
    const names = new Set<string>(Object.keys(teams));
    for (const o of Object.values(bookingsByKey)) {
      for (const p of o.pr || []) names.add(p);
    }
    for (const e of events) {
      if (e.w) names.add(e.w);
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [bookingsByKey, events, teams]);

  const weekKeys = useMemo(() => getWeekDayKeys(etParts(nowMs).key), [nowMs]);

  const dayCounts = useMemo(() => {
    const map: Record<string, number[]> = {};
    for (const o of Object.values(bookingsByKey)) {
      const idx = weekKeys.indexOf(o.day);
      if (idx < 0) continue;
      for (const name of o.pr || []) {
        if (!map[name]) map[name] = [0, 0, 0, 0, 0, 0, 0];
        map[name][idx]++;
      }
    }
    return map;
  }, [bookingsByKey, weekKeys]);

  const [draft, setDraft] = useState<Record<string, string>>(teams);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [teamFilter, setTeamFilter] = useState<string>("all");

  useEffect(() => {
    setDraft(teams);
    setStatusMsg(null);
  }, [teams]);

  const teamLabels = useMemo(() => {
    const set = new Set<string>();
    for (const value of Object.values(draft)) {
      const label = (value || "").trim();
      if (label) set.add(label);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [draft]);

  const filteredNames = useMemo(
    () =>
      cleanerNames.filter((name) =>
        teamFilter === "all"
          ? true
          : (draft[name] || "").trim() === teamFilter,
      ),
    [cleanerNames, draft, teamFilter],
  );

  const weekTotals = useMemo(() => {
    const map: Record<string, number> = {};
    for (const [name, counts] of Object.entries(dayCounts)) {
      map[name] = counts.reduce((sum, n) => sum + n, 0);
    }
    return map;
  }, [dayCounts]);

  async function handleSave() {
    setSaving(true);
    setStatusMsg(null);
    try {
      await onSaveTeams(draft);
      setStatusMsg("Equipes salvas!");
    } catch {
      setStatusMsg("Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 nl-screen-enter">
      <header className="sticky top-0 z-20 -mx-4 px-4 pt-[max(16px,env(safe-area-inset-top))] pb-2 nl-glass-header nl-subpage-header flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="nl-back-pill nl-press"
          aria-label="Voltar para Configurações"
        >
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          Ajustes
        </button>
        <h1 className="nl-headline text-[var(--nl-ink)]">Equipes &amp; Escalas</h1>
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="nl-btn-soft min-h-[36px] px-3 disabled:opacity-60"
        >
          {saving ? "Salvando…" : "Salvar"}
        </button>
      </header>

      <ScreenTitle
        title="Equipes"
        meta={`${cleanerNames.length} cleaners`}
      />

      <GlassHero className="flex-row items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="nl-label uppercase tracking-wider text-[var(--nl-soft)]">
            Cleaners ativas
          </p>
          <p className="nl-headline text-[var(--nl-ink)] tabular-nums mt-1">
            {cleanerNames.length} profissionais
          </p>
          <p className="nl-body-sm text-[var(--nl-muted)] text-balance mt-1">
            Defina a equipe de cada cleaner e revise as rotas da semana.
          </p>
        </div>
        <Users className="w-7 h-7 text-[var(--nl-bright)] flex-none" aria-hidden="true" />
      </GlassHero>

      <div className="nl-chip-row" role="group" aria-label="Filtrar por equipe">
        <button
          type="button"
          aria-pressed={teamFilter === "all"}
          onClick={() => setTeamFilter("all")}
          className="nl-chip"
        >
          Todas
        </button>
        {teamLabels.map((label) => (
          <button
            key={label}
            type="button"
            aria-pressed={teamFilter === label}
            onClick={() => setTeamFilter(teamFilter === label ? "all" : label)}
            className="nl-chip"
          >
            {label}
          </button>
        ))}
      </div>

      <section className="flex flex-col gap-3" aria-label="Lista de cleaners e escalas">
        {filteredNames.length === 0 ? (
          <div className="nl-card p-8 text-center">
            <p className="nl-body-sm text-[var(--nl-muted)]">
              {cleanerNames.length === 0
                ? "Ainda não há cleaners lidas dos e-mails."
                : "Nenhuma cleaner nesta equipe."}
            </p>
          </div>
        ) : (
          filteredNames.map((name) => {
            const teamLabel = (draft[name] || "").trim();
            const counts = dayCounts[name] || [0, 0, 0, 0, 0, 0, 0];
            return (
              <article key={name} className="nl-card p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="nl-title text-[var(--nl-ink)] break-words">
                      {name}
                    </h2>
                    <p className="nl-body-sm text-[var(--nl-muted)]">
                      {weekTotals[name] || 0} casas esta semana · Atlanta
                    </p>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full nl-label whitespace-nowrap ${
                      teamLabel
                        ? "bg-[var(--nl-fill)]/20 border border-[var(--nl-primary)]/40 text-[var(--nl-bright)]"
                        : "bg-[var(--nl-surface-high)] border border-[var(--nl-outline)]/60 text-[var(--nl-subtle)]"
                    }`}
                  >
                    {teamLabel || "Sem equipe"}
                  </span>
                </div>

                <div className="grid grid-cols-6 gap-1.5 pt-2 border-t border-[var(--nl-border)]/60 text-center">
                  {WEEK_LABELS.map((label, idx) => {
                    const count = counts[idx] || 0;
                    return (
                      <span
                        key={label}
                        aria-label={`${label}: ${count} ${count === 1 ? "casa" : "casas"}`}
                        className={`py-1 rounded-[8px] nl-label tabular-nums ${
                          count > 0
                            ? "bg-[var(--nl-fill)]/25 text-[var(--nl-soft)]"
                            : "bg-[var(--nl-bg)]/50 text-[var(--nl-muted)]"
                        }`}
                      >
                        {label}
                        {count > 0 ? ` ${count}` : ""}
                      </span>
                    );
                  })}
                </div>

                <label className="flex items-center gap-2">
                  <span className="nl-label text-[var(--nl-muted)] whitespace-nowrap">
                    Equipe
                  </span>
                  <input
                    type="text"
                    placeholder="Ex.: Equipe 5"
                    value={draft[name] || ""}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, [name]: e.target.value }))
                    }
                    className="nl-input min-h-[44px] text-[15px]"
                  />
                </label>
              </article>
            );
          })
        )}
      </section>

      <button
        type="button"
        disabled={saving}
        onClick={() => void handleSave()}
        className="nl-btn-primary w-full disabled:opacity-60"
      >
        {saving ? "Salvando…" : "Salvar Equipes"}
      </button>

      {statusMsg ? (
        <p
          className={`nl-body-sm text-center font-semibold ${
            statusMsg.startsWith("Erro") ? "text-[var(--nl-danger-text)]" : "text-[var(--nl-success-text)]"
          }`}
        >
          {statusMsg}
        </p>
      ) : null}
    </div>
  );
}
