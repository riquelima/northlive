"use client";

import React, { useMemo, useState } from "react";
import { Users, X } from "lucide-react";
import { useAnimatedModal } from "@/lib/client/use-animated-modal";
import type { ScheduledBooking, StatusEvent } from "@/lib/north-live/types";

interface TeamsModalProps {
  open: boolean;
  onClose: () => void;
  bookingsByKey: Record<string, ScheduledBooking>;
  events: StatusEvent[];
  teams: Record<string, string>;
  onSaveTeams: (map: Record<string, string>) => Promise<void>;
}

export function TeamsModal({
  open,
  onClose,
  bookingsByKey,
  events,
  teams,
  onSaveTeams,
}: TeamsModalProps) {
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

  const [draft, setDraft] = useState<Record<string, string>>(teams);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const { mounted, closing } = useAnimatedModal(open, onClose);

  React.useEffect(() => {
    if (open) {
      setDraft(teams);
      setStatusMsg(null);
    }
  }, [open, teams]);

  if (!mounted) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4 ${
        closing ? "nl-sheet-backdrop-out" : "nl-sheet-backdrop-in"
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="teams-title"
    >
      <div
        className={`w-full max-w-[480px] rounded-t-3xl sm:rounded-3xl bg-[var(--nl-surface)] border border-[var(--nl-border)] p-5 pt-3 sm:pt-5 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl max-h-[88dvh] flex flex-col ${
          closing ? "nl-sheet-out" : "nl-sheet-in"
        }`}
      >
        <div
          aria-hidden="true"
          className="w-10 h-1 rounded-full bg-[var(--nl-border)] mx-auto mb-3 sm:hidden"
        />
        <div className="flex items-center justify-between gap-3 mb-2">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-[#0A2E3C] text-[#0EC0E0] flex items-center justify-center">
              <Users className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="teams-title" className="text-lg font-bold leading-tight">
                Cleaner → Equipe
              </h2>
              <p className="text-xs text-[var(--nl-muted)]">
                Os e-mails só trazem o nome da cleaner
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar equipes"
            className="w-11 h-11 rounded-xl flex items-center justify-center hover:bg-[var(--nl-surface-muted)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-[var(--nl-muted)] mb-3">
          Defina a equipe de cada cleaner (ex.: Equipe 5). Aparece nos cards para toda a operação.
        </p>

        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
          {cleanerNames.length === 0 ? (
            <p className="text-sm text-[var(--nl-muted)] py-6 text-center">
              Ainda não há cleaners lidas dos e-mails.
            </p>
          ) : (
            cleanerNames.map((name) => (
              <div
                key={name}
                className="flex flex-col gap-1.5 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface-muted)]/50 px-3 py-2.5 min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between min-[420px]:gap-3"
              >
                <label
                  htmlFor={`team-${name}`}
                  className="text-sm font-semibold break-words leading-snug min-[420px]:flex-1"
                >
                  {name}
                </label>
                <input
                  id={`team-${name}`}
                  type="text"
                  placeholder="Ex.: Equipe 5"
                  value={draft[name] || ""}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, [name]: e.target.value }))
                  }
                  className="w-full min-h-[44px] px-2.5 rounded-lg border border-[var(--nl-border)] bg-[var(--nl-surface)] text-base min-[420px]:w-36"
                />
              </div>
            ))
          )}
        </div>

        <div className="pt-4 mt-2 border-t border-[var(--nl-border)] flex items-center gap-2.5">
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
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
            }}
            className="flex-1 min-h-[46px] rounded-xl bg-[#0A7A92] text-white font-bold text-sm nl-tap disabled:opacity-60"
          >
            {saving ? "Salvando…" : "Salvar Equipes"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] px-4 rounded-xl bg-[var(--nl-surface-muted)] font-semibold text-sm nl-tap"
          >
            Fechar
          </button>
        </div>
        {statusMsg ? (
          <p className="text-xs text-center font-semibold text-[#1F9D5A] mt-2">
            {statusMsg}
          </p>
        ) : null}
      </div>
    </div>
  );
}
