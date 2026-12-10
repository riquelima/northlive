"use client";

import React, { useMemo, useState } from "react";
import { UserPlus } from "./fa-icons";
import { etParts } from "@/lib/north-live/time";
import type { LeadItem } from "@/lib/north-live/types";
import {
  EmptyCard,
  GlassHero,
  HeroStat,
  ScreenTitle,
  Segmented,
  SolidChip,
} from "./MobileUI";

export type LeadAiStatus =
  | "none"
  | "queued"
  | "calling"
  | "answered"
  | "booked"
  | "declined";

export interface LeadContactInfo {
  status: LeadAiStatus;
  at?: number;
}

interface LeadsViewProps {
  leads: LeadItem[];
  /** Filled in once the AI calling integration lands. */
  contacts?: Record<string, LeadContactInfo>;
}

const AI_STATUS_META: Record<LeadAiStatus, { label: string; hex: string }> = {
  none: { label: "Aguardando IA", hex: "#64748B" },
  queued: { label: "Na fila da IA", hex: "#0EC0E0" },
  calling: { label: "IA ligando", hex: "#C99700" },
  answered: { label: "IA falou", hex: "#0A7A92" },
  booked: { label: "Agendou", hex: "#1F9D5A" },
  declined: { label: "Sem interesse", hex: "#D93636" },
};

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

const PAGE_SIZE = 40;

type LeadFilter = "all" | "pending" | "contacted";

function leadDay(t: number): string {
  const p = etParts(t);
  return `${String(p.d).padStart(2, "0")} ${MONTHS_PT[p.m - 1]}`;
}

export function LeadsView({ leads, contacts }: LeadsViewProps) {
  const [filter, setFilter] = useState<LeadFilter>("all");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const sorted = useMemo(
    () => [...leads].sort((a, b) => b.t - a.t),
    [leads],
  );

  const statusOf = (lead: LeadItem): LeadAiStatus =>
    contacts?.[lead.id]?.status ?? "none";

  const counts = useMemo(() => {
    let contacted = 0;
    let booked = 0;
    for (const lead of sorted) {
      const status = statusOf(lead);
      if (status !== "none") contacted++;
      if (status === "booked") booked++;
    }
    return { total: sorted.length, contacted, booked, pending: sorted.length - contacted };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contacts, sorted]);

  const filtered = useMemo(
    () =>
      sorted.filter((lead) => {
        if (filter === "all") return true;
        const contacted = statusOf(lead) !== "none";
        return filter === "contacted" ? contacted : !contacted;
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }),
    [filter, sorted, contacts],
  );

  const shown = filtered.slice(0, visibleCount);
  const remaining = filtered.length - shown.length;

  return (
    <div className="flex flex-col gap-4">
      <ScreenTitle title="Leads" meta={`${counts.total} no total`} />

      <GlassHero>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="nl-label uppercase tracking-wider text-[var(--nl-soft)]">
              Leads recebidos
            </p>
            <p className="nl-display tabular-nums mt-1 text-[var(--nl-ink)]">
              {counts.total}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--nl-fill)]/20 border border-[var(--nl-primary)]/40 text-[var(--nl-bright)] nl-label">
            <UserPlus className="w-3 h-3" aria-hidden="true" />
            Gmail
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--nl-border)]/60">
          <HeroStat label="Sem contato" value={counts.pending} />
          <HeroStat label="Contatados" value={counts.contacted} tone="primary" />
          <HeroStat label="Agendaram" value={counts.booked} />
        </div>
      </GlassHero>

      <Segmented
        options={[
          { id: "all" as const, label: "Todos" },
          { id: "pending" as const, label: "Sem contato" },
          { id: "contacted" as const, label: "Contatados" },
        ]}
        value={filter}
        onChange={(id) => {
          setFilter(id);
          setVisibleCount(PAGE_SIZE);
        }}
        ariaLabel="Filtrar leads"
      />

      {!filtered.length ? (
        <EmptyCard>
          {sorted.length
            ? "Nenhum lead neste filtro."
            : "Nenhum lead recebido ainda."}
        </EmptyCard>
      ) : (
        <section className="flex flex-col gap-2.5" aria-label="Lista de leads">
          {shown.map((lead) => {
            const status = statusOf(lead);
            const meta = AI_STATUS_META[status];
            return (
              <article
                key={lead.id}
                className="nl-glass-card p-4 flex flex-col gap-2.5"
              >
                <header className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex flex-col gap-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <SolidChip hex="#0EC0E0">
                        {lead.who || "Gmail"}
                      </SolidChip>
                      <span className="nl-mono text-[var(--nl-muted)] tabular-nums">
                        {leadDay(lead.t)}
                      </span>
                    </div>
                    <h2 className="nl-title text-[var(--nl-ink)] break-words">
                      {lead.cu}
                    </h2>
                  </div>
                  <SolidChip hex={meta.hex}>{meta.label}</SolidChip>
                </header>

                {lead.d ? (
                  <p className="nl-body-sm text-[var(--nl-muted)] line-clamp-2">
                    {lead.d}
                  </p>
                ) : null}

                <footer className="pt-2 border-t border-[var(--nl-border)]/60 flex items-center justify-between gap-2">
                  <span className="nl-label text-[var(--nl-muted)] truncate">
                    Chegou em {leadDay(lead.t)}
                  </span>
                  <span className="nl-label text-[var(--nl-muted)] whitespace-nowrap">
                    IA ainda não integrada
                  </span>
                </footer>
              </article>
            );
          })}

          {remaining > 0 ? (
            <button
              type="button"
              onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
              className="w-full min-h-[44px] rounded-full border border-[var(--nl-border)] bg-[var(--nl-surface)] nl-label text-[var(--nl-ink)] nl-press"
            >
              Mostrar mais {Math.min(PAGE_SIZE, remaining)} · restam {remaining}
            </button>
          ) : null}
        </section>
      )}
    </div>
  );
}
