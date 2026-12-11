"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Share, UserPlus } from "./fa-icons";
import { hapticSuccess } from "@/lib/client/haptics";
import { etParts } from "@/lib/north-live/time";
import type { LeadCallStatus, LeadItem } from "@/lib/north-live/types";
import {
  EmptyCard,
  GlassHero,
  HeroStat,
  ScreenTitle,
  Segmented,
  SolidChip,
} from "./MobileUI";

interface LeadsViewProps {
  leads: LeadItem[];
  focusedId?: string | null;
  onRefresh?: () => Promise<void> | void;
}

const CALL_STATUS_META: Record<LeadCallStatus, { label: string; hex: string }> = {
  queued: { label: "Na fila", hex: "#0EC0E0" },
  calling: { label: "Ligando", hex: "#C99700" },
  answered: { label: "Atendeu", hex: "#0A7A92" },
  transferred: { label: "Transferiu", hex: "#1F9D5A" },
  booked: { label: "Agendou", hex: "#1F9D5A" },
  declined: { label: "Sem interesse", hex: "#D93636" },
  no_answer: { label: "Sem resposta", hex: "#64748B" },
  busy: { label: "Ocupado", hex: "#E2701A" },
  failed: { label: "Falhou", hex: "#D93636" },
};

const CONTACTED: ReadonlySet<LeadCallStatus> = new Set([
  "answered",
  "transferred",
  "booked",
  "declined",
  "no_answer",
  "failed",
]);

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

export function LeadsView({ leads, focusedId, onRefresh }: LeadsViewProps) {
  const [filter, setFilter] = useState<LeadFilter>("all");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [importing, setImporting] = useState(false);
  const [calling, setCalling] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(
    null,
  );
  const [pendingCall, setPendingCall] = useState<string[] | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const sorted = useMemo(() => [...leads].sort((a, b) => b.t - a.t), [leads]);

  const isContacted = (lead: LeadItem): boolean =>
    Boolean(lead.call && CONTACTED.has(lead.call.status));

  const counts = useMemo(() => {
    let contacted = 0;
    let booked = 0;
    for (const lead of sorted) {
      if (isContacted(lead)) contacted++;
      if (lead.call?.status === "booked" || lead.call?.status === "transferred") {
        booked++;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return { total: sorted.length, contacted, booked, pending: sorted.length - contacted };
  }, [sorted]);

  const filtered = useMemo(
    () =>
      sorted.filter((lead) => {
        if (filter === "all") return true;
        return filter === "contacted" ? isContacted(lead) : !isContacted(lead);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }),
    [filter, sorted],
  );

  const hasActiveCall = sorted.some(
    (lead) => lead.call && (lead.call.status === "queued" || lead.call.status === "calling"),
  );

  // While a call is open, refresh a little faster so the status catches up.
  useEffect(() => {
    if (!hasActiveCall || !onRefresh) return;
    const timer = window.setInterval(() => {
      void onRefresh();
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [hasActiveCall, onRefresh]);

  useEffect(() => {
    if (!focusedId) return;
    setFilter("all");
    const idx = sorted.findIndex((lead) => lead.id === focusedId);
    if (idx >= 0) setVisibleCount(Math.max(PAGE_SIZE, idx + 1));
    const t = window.setTimeout(() => {
      document
        .querySelectorAll<HTMLElement>("[data-lead-id]")
        .forEach((el) => {
          if (el.dataset.leadId === focusedId) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        });
    }, 500);
    return () => window.clearTimeout(t);
  }, [focusedId, sorted]);

  const shown = filtered.slice(0, visibleCount);
  const remaining = filtered.length - shown.length;

  const callable = sorted.filter((lead) => lead.ph && !lead.call);

  async function handleFile(file: File | null) {
    if (!file || importing) return;
    setImporting(true);
    setNotice(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/ops/leads/import", {
        method: "POST",
        body: form,
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        imported?: number;
        skipped?: number;
        usedAi?: boolean;
      };
      if (!res.ok || !json.ok) {
        setNotice({
          text: json.error || "Não foi possível importar a planilha.",
          error: true,
        });
        return;
      }
      setNotice({
        text: `${json.imported} lead(s) importado(s)${
          json.skipped ? ` · ${json.skipped} ignorado(s)` : ""
        }${json.usedAi ? " · colunas lidas pela IA" : ""}.`,
        error: false,
      });
      await onRefresh?.();
    } catch {
      setNotice({ text: "Erro de conexão ao importar.", error: true });
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleShare(lead: LeadItem) {
    const text = `${lead.cu}${lead.ph ? ` · ${lead.ph}` : ""}${lead.d ? ` · ${lead.d}` : ""}`;
    const url = `${window.location.origin}/?tab=lead&lead=${encodeURIComponent(lead.id)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Lead North Live", text, url });
        return;
      }
      throw new Error("no-share");
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        setNotice({ text: "Lead copiado para a área de transferência.", error: false });
      } catch {
        setNotice({ text: "Não foi possível compartilhar.", error: true });
      }
    }
  }

  async function handleCall(ids: string[]) {
    if (!ids.length || calling) return;
    setCalling(true);
    setNotice(null);
    try {
      const res = await fetch("/api/ops/leads/call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        started?: string[];
        failed?: Array<{ id: string; error: string }>;
      };
      if (!res.ok || !json.ok) {
        setNotice({
          text: json.error || "Não foi possível iniciar a ligação.",
          error: true,
        });
        return;
      }
      hapticSuccess();
      setNotice({
        text: `${json.started?.length || 0} ligação(ões) na fila.`,
        error: false,
      });
      await onRefresh?.();
    } catch {
      setNotice({ text: "Erro de conexão ao ligar.", error: true });
    } finally {
      setCalling(false);
    }
  }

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
            Gmail + planilha
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--nl-border)]/60">
          <HeroStat label="Sem contato" value={counts.pending} />
          <HeroStat label="Contatados" value={counts.contacted} tone="primary" />
          <HeroStat label="Agendaram" value={counts.booked} />
        </div>
      </GlassHero>

      <input
        ref={fileRef}
        type="file"
        accept=".csv,.tsv,.txt,.xlsx,.xls"
        className="hidden"
        onChange={(e) => void handleFile(e.target.files?.[0] || null)}
      />

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={importing}
          onClick={() => fileRef.current?.click()}
          className="nl-btn-soft min-h-[44px] disabled:opacity-60"
        >
          {importing ? "Lendo planilha…" : "Importar planilha"}
        </button>
        <button
          type="button"
          disabled={calling || callable.length === 0}
          onClick={() => setPendingCall(callable.slice(0, 25).map((lead) => lead.id))}
          className="nl-btn-primary min-h-[44px] text-[11px] disabled:opacity-50"
        >
          {calling ? "Iniciando…" : `Iniciar ligações (${callable.length})`}
        </button>
      </div>

      {notice ? (
        <p
          role="status"
          className={`nl-body-sm rounded-2xl px-3.5 py-2.5 border ${
            notice.error
              ? "text-[var(--nl-danger-text)] bg-[#d93636]/10 border-[#d93636]/30"
              : "text-[var(--nl-success-text)] bg-[#1f9d5a]/10 border-[#1f9d5a]/30"
          }`}
        >
          {notice.text}
        </p>
      ) : null}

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
            const call = lead.call;
            const meta = call ? CALL_STATUS_META[call.status] : null;
            return (
              <article
                key={lead.id}
                data-lead-id={lead.id}
                className={`nl-glass-card p-4 flex flex-col gap-2.5 ${
                  focusedId === lead.id ? "ring-2 ring-[var(--nl-primary)]" : ""
                }`}
              >
                <header className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex flex-col gap-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <SolidChip hex="#0EC0E0">{lead.who || "Gmail"}</SolidChip>
                      <span className="nl-mono text-[var(--nl-muted)] tabular-nums">
                        {leadDay(lead.t)}
                      </span>
                    </div>
                    <h2 className="nl-title text-[var(--nl-ink)] break-words">
                      {lead.cu}
                    </h2>
                  </div>
                  <SolidChip hex={meta?.hex || "#64748B"}>
                    {meta?.label || "Aguardando IA"}
                  </SolidChip>
                </header>

                {lead.d ? (
                  <p className="nl-body-sm text-[var(--nl-muted)] line-clamp-2">
                    {lead.d}
                  </p>
                ) : null}

                <footer className="pt-2 border-t border-[var(--nl-border)]/60 flex items-center justify-between gap-2">
                  <span className="nl-label text-[var(--nl-muted)] truncate tabular-nums">
                    {lead.ph || "Sem telefone"}
                  </span>
                  <span className="flex items-center gap-1.5 flex-none">
                    <button
                      type="button"
                      aria-label={`Compartilhar ${lead.cu}`}
                      onClick={() => void handleShare(lead)}
                      className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--nl-soft)] nl-press"
                    >
                      <Share className="w-4 h-4" aria-hidden="true" />
                    </button>
                  {lead.ph ? (
                    <button
                      type="button"
                      disabled={calling || Boolean(call)}
                      onClick={() => setPendingCall([lead.id])}
                      className="nl-btn-soft min-h-[36px] px-3 disabled:opacity-50"
                    >
                      {call ? CALL_STATUS_META[call.status].label : "Iniciar ligação"}
                    </button>
                  ) : (
                    <span className="nl-label text-[var(--nl-muted)] whitespace-nowrap">
                      Sem telefone
                    </span>
                  )}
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

      {pendingCall ? (
        <div
          className="nl-dialog-backdrop fixed inset-0 z-50 flex items-center justify-center p-5"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingCall(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="call-warning-title"
            className="nl-glass-dialog nl-dialog-in w-full max-w-[340px] p-5 flex flex-col gap-4"
          >
            <div className="flex items-center gap-3">
              <span className="w-11 h-11 flex-none rounded-full flex items-center justify-center bg-[#e2701a]/20 border border-[#e2701a]/40 text-[var(--nl-warn-text)]">
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 id="call-warning-title" className="nl-headline text-[var(--nl-ink)]">
                  Iniciar {pendingCall.length === 1 ? "1 ligação" : `${pendingCall.length} ligações`}?
                </h2>
                <p className="nl-body-sm text-[var(--nl-muted)]">
                  A IA da North Cleaning vai discar agora.
                </p>
              </div>
            </div>

            <p className="nl-body-sm rounded-2xl bg-[#e2701a]/10 border border-[#e2701a]/30 text-[var(--nl-warn-text)] px-3.5 py-3">
              Cada ligação consome créditos de IA e de telefonia. Use com cautela.
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPendingCall(null)}
                className="nl-btn-soft min-h-[44px]"
              >
                Cancelar
              </button>
              <button
                type="button"
                autoFocus
                disabled={calling}
                onClick={() => {
                  const ids = pendingCall;
                  setPendingCall(null);
                  void handleCall(ids);
                }}
                className="nl-btn-primary min-h-[44px] disabled:opacity-60"
              >
                {calling ? "Ligando…" : "Ligar agora"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
