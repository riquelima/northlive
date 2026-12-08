"use client";

import React, { useMemo, useState } from "react";
import {
  ChevronDown,
  Clock,
  ExternalLink,
  EyeOff,
  MapPin,
  Phone,
  RotateCcw,
  Search,
  Sparkles,
} from "lucide-react";
import {
  STATUS_META,
  computeCleaningStatus,
  getGoneReason,
  isBookingVisible,
  matchPayment,
} from "@/lib/north-live/schedule-engine";
import {
  etParts,
  formatDuration,
  formatTime,
  parseDayKey,
  relativeWhen,
  shortDate,
  weekdayShort,
} from "@/lib/north-live/time";
import type {
  AlertItem,
  BookingConfirmation,
  CleaningStatus,
  ManualPaymentEntry,
  PaymentMethodOption,
  ScheduledBooking,
  StatusEvent,
} from "@/lib/north-live/types";

interface AgendaViewProps {
  role?: "admin" | "team";
  selectedDay: string;
  bookingsByKey: Record<string, ScheduledBooking>;
  events: StatusEvent[];
  alerts: AlertItem[];
  teams: Record<string, string>;
  paidManual: Record<string, ManualPaymentEntry>;
  hiddenBookings: Record<string, 1 | -1>;
  confirmations: Record<string, BookingConfirmation>;
  gmailConnected: boolean;
  nowMs: number;
  onSaveManualPay: (key: string, entry: ManualPaymentEntry | null) => Promise<void>;
  onToggleHide: (key: string, hide: boolean) => Promise<void>;
  onSetConfirmation: (
    key: string,
    status: "pending" | "confirmed" | "cancelled",
  ) => Promise<void>;
}

const CONFIRMATION_OPTIONS = [
  {
    id: "pending",
    label: "Pendente",
    active:
      "border-[#E2701A]/60 bg-[#E2701A]/15 text-[#B5540E] dark:text-[#FF9E57]",
  },
  {
    id: "confirmed",
    label: "Confirmado",
    active: "border-[#1F9D5A] bg-[#1F9D5A] text-white",
  },
  {
    id: "cancelled",
    label: "Cancelado",
    active: "border-[#D93636] bg-[#D93636] text-white",
  },
] as const;

const PAYMENT_METHODS: PaymentMethodOption[] = [
  "Zelle",
  "Venmo",
  "Square",
  "Dinheiro",
  "Cheque",
  "Cartão",
];

export function AgendaView({
  role = "admin",
  selectedDay,
  bookingsByKey,
  events,
  alerts,
  teams,
  paidManual,
  hiddenBookings,
  confirmations,
  gmailConnected,
  nowMs,
  onSaveManualPay,
  onToggleHide,
  onSetConfirmation,
}: AgendaViewProps) {
  const isAdmin = role === "admin";
  const [filterStatus, setFilterStatus] = useState<"all" | CleaningStatus>("all");
  const [selectedTeam, setSelectedTeam] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [payDrafts, setPayDrafts] = useState<
    Record<string, { amount: string; method: string }>
  >({});
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const today = etParts(nowMs);
  const isToday = selectedDay === today.key;
  const dayParts = parseDayKey(selectedDay);
  const dayTitle = isToday
    ? `Hoje, ${weekdayShort(dayParts)} ${shortDate(selectedDay)}`
    : `${weekdayShort(dayParts).replace(/^./, (c) => c.toUpperCase())} ${shortDate(selectedDay)}`;

  const { visibleRows, goneRows, statusCounts } = useMemo(() => {
    const dayItems = Object.values(bookingsByKey).filter(
      (b) => b.day === selectedDay,
    );
    const vis = dayItems
      .filter((b) => isBookingVisible(b, hiddenBookings, nowMs))
      .sort(
        (a, b) =>
          (a.st ?? 9999) - (b.st ?? 9999) ||
          String(a.cu).localeCompare(String(b.cu)),
      )
      .map((o) => ({
        o,
        s: computeCleaningStatus(o, events, today, nowMs),
      }));

    const gone = dayItems
      .filter((b) => !isBookingVisible(b, hiddenBookings, nowMs))
      .sort((a, b) => (a.st ?? 9999) - (b.st ?? 9999));

    const counts: Record<CleaningStatus, number> = {
      sched: 0,
      warn: 0,
      otw: 0,
      clean: 0,
      done: 0,
      late: 0,
      nodata: 0,
    };
    for (const row of vis) {
      counts[row.s.st]++;
    }

    return { visibleRows: vis, goneRows: gone, statusCounts: counts };
  }, [bookingsByKey, events, hiddenBookings, nowMs, selectedDay, today]);

  const teamFilterOptions = useMemo(() => {
    const labels = new Set<string>();
    for (const { o, s } of visibleRows) {
      const names = s.ps.length > 0 ? s.ps.map((p) => p.w) : o.pr || [];
      for (const n of names) {
        const label = teams[n]?.trim() || n.trim();
        if (label) labels.add(label);
      }
    }
    return [...labels].sort((a, b) => a.localeCompare(b));
  }, [teams, visibleRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleRows.filter(({ o, s }) => {
      if (filterStatus !== "all" && s.st !== filterStatus) return false;
      if (selectedTeam !== "all") {
        const names = s.ps.length > 0 ? s.ps.map((p) => p.w) : o.pr || [];
        const matchesTeam = names.some((n) => (teams[n]?.trim() || n.trim()) === selectedTeam);
        if (!matchesTeam) return false;
      }
      if (!q) return true;
      const haystack = [
        o.cu,
        ...(o.pr || []),
        ...s.ps.map((p) => p.w),
        ...s.ps.map((p) => teams[p.w] || ""),
        o.id,
        o.ad || "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [visibleRows, filterStatus, selectedTeam, searchQuery, teams]);

  const tiles: Array<{
    key: "all" | CleaningStatus;
    label: string;
    count: number;
    hex: string;
  }> = [
    { key: "all", label: "Total", count: visibleRows.length, hex: "#0A7A92" },
    { key: "late", label: "Atrasadas", count: statusCounts.late, hex: STATUS_META.late.hex },
    { key: "warn", label: "Sem On the way", count: statusCounts.warn, hex: STATUS_META.warn.hex },
    { key: "otw", label: "A caminho", count: statusCounts.otw, hex: STATUS_META.otw.hex },
    { key: "clean", label: "Limpando", count: statusCounts.clean, hex: STATUS_META.clean.hex },
    { key: "done", label: "Finalizadas", count: statusCounts.done, hex: STATUS_META.done.hex },
    { key: "sched", label: "Agendadas", count: statusCounts.sched, hex: STATUS_META.sched.hex },
  ];

  const fmtTs = (ts?: number) => (ts ? formatTime(etParts(ts).min) : "–");

  return (
    <div className="space-y-3.5">
      {/* Summary KPI tiles */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar snap-x snap-proximity scroll-px-3 pb-0.5">
        {tiles
          .filter((t) => t.key === "all" || t.count > 0 || filterStatus === t.key)
          .map((tile) => {
            const active = filterStatus === tile.key;
            return (
              <button
                key={tile.key}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  setFilterStatus(
                    filterStatus === tile.key && tile.key !== "all" ? "all" : tile.key,
                  )
                }
                style={{ borderLeftColor: tile.hex, borderColor: active ? tile.hex : undefined }}
                className={`flex-none min-w-[92px] min-h-[56px] px-3 py-2 rounded-2xl border border-[var(--nl-border)] border-l-[5px] text-left snap-start nl-tap ${
                  active
                    ? "bg-[var(--nl-surface-muted)] shadow-sm"
                    : "bg-[var(--nl-surface)]"
                }`}
              >
                <span className="block text-[22px] font-extrabold leading-none tabular-nums">
                  {tile.count}
                </span>
                <span className="block text-[11px] font-medium text-[var(--nl-muted)] mt-1 whitespace-nowrap">
                  {tile.label}
                </span>
              </button>
            );
          })}
      </div>

      {/* Day Header + Search */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-bold tracking-tight">{dayTitle}</h2>
          <span className="text-xs font-medium text-[var(--nl-muted)]">
            Atlanta (ET)
          </span>
        </div>

        <div className="relative">
          <Search
            className="w-4 h-4 text-[var(--nl-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar cliente, cleaner ou #booking"
            className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-base placeholder:text-[var(--nl-muted)] focus:outline-none focus:border-[#0A7A92]"
          />
        </div>

        {teamFilterOptions.length > 1 ? (
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar snap-x snap-proximity scroll-px-3 pb-0.5">
            <button
              type="button"
              aria-pressed={selectedTeam === "all"}
              onClick={() => setSelectedTeam("all")}
                className={`flex-none min-h-[44px] px-3 rounded-full text-xs font-semibold border snap-start nl-tap whitespace-nowrap ${
                selectedTeam === "all"
                  ? "bg-[#0A2E3C] text-white border-[#0A2E3C] dark:bg-[#0EC0E0] dark:text-[#06212C] dark:border-[#0EC0E0]"
                  : "bg-[var(--nl-surface)] border-[var(--nl-border)] text-[var(--nl-ink)]"
              }`}
            >
              Todas equipes
            </button>
            {teamFilterOptions.map((teamLabel) => {
              const active = selectedTeam === teamLabel;
              return (
                <button
                  key={teamLabel}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedTeam(active ? "all" : teamLabel)}
                  className={`flex-none min-h-[44px] px-3 rounded-full text-xs font-semibold border snap-start nl-tap whitespace-nowrap ${
                    active
                      ? "bg-[#0A2E3C] text-white border-[#0A2E3C] dark:bg-[#0EC0E0] dark:text-[#06212C] dark:border-[#0EC0E0]"
                      : "bg-[var(--nl-surface)] border-[var(--nl-border)] text-[var(--nl-ink)]"
                  }`}
                >
                  {teamLabel}
                </button>
              );
            })}
          </div>
        ) : null}

        <p className="text-xs text-[var(--nl-muted)] leading-relaxed">
          {isAdmin
            ? isToday
              ? "Toque numa limpeza para ver endereço, telefone, lançar Zelle ou editar."
              : "Dias à frente mostram o que o Booking Koala avisou por e-mail e recorrentes fixas (ex.: Naturalbody SPA). O total completo entra na véspera."
            : isToday
              ? "Toque numa limpeza para ver endereço, telefone da cliente e registrar pagamento."
              : "Veja os agendamentos da equipe previstos para os próximos dias."}
        </p>
      </div>

      {/* Cleaning Cards */}
      <div key={selectedDay} className="nl-screen-enter">
      {!visibleRows.length ? (
        <div className="rounded-2xl border border-dashed border-[var(--nl-border)] bg-[var(--nl-surface)] p-8 text-center">
          <p className="text-sm font-medium text-[var(--nl-muted)]">
            {gmailConnected
              ? "Nenhuma limpeza confirmada para este dia."
              : isAdmin
                ? "Conecte o Gmail no topo para carregar as limpezas ao vivo."
                : "Nenhuma limpeza carregada no momento. Aguarde a sincronização do administrador."}
          </p>
        </div>
      ) : !filteredRows.length ? (
        <div className="rounded-2xl border border-[var(--nl-border)] bg-[var(--nl-surface)] p-8 text-center">
          <p className="text-sm text-[var(--nl-muted)]">
            Nenhuma limpeza corresponde ao filtro ou busca.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredRows.map(({ o, s }) => {
            const meta = STATUS_META[s.st];
            const isExpanded = expandedKey === o.k;
            const names = s.ps.length > 0 ? s.ps.map((p) => p.w) : o.pr || [];
            const whoText =
              names.length > 0
                ? names.map((n) => (teams[n] ? `${n} · ${teams[n]}` : n)).join(", ")
                : o.unas
                  ? "Sem profissional"
                  : "—";

            const subText =
              s.st === "late" && o.st != null
                ? `+${today.min - o.st} min sem clock in`
                : s.st === "clean" || s.st === "done"
                  ? `${formatDuration(s.work)} na casa`
                  : s.st === "warn" && s.noOtw
                    ? `aviso às ${fmtTs(s.noOtw)}`
                    : "";

            const pay = matchPayment(o, alerts, paidManual);
            const paySummary = pay
              ? pay.p.map((p) => `${p.amt} por ${p.d}`).join(" + ") +
                (pay.ok ? "" : ` · pago por ${pay.p[0].cu}, confira`)
              : "";

            const manualEntry = paidManual[o.k];
            const draft = payDrafts[o.k] ?? {
              amount: manualEntry?.a || "",
              method: manualEntry?.v || "Zelle",
            };

            return (
              <div
                key={o.k}
                style={{ borderLeftColor: meta.hex }}
                className="rounded-2xl border border-[var(--nl-border)] border-l-[6px] bg-[var(--nl-surface)] shadow-xs overflow-hidden transition-all duration-200"
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => setExpandedKey(isExpanded ? null : o.k)}
                  className="w-full text-left p-3.5 active:bg-[var(--nl-surface-muted)]/70 nl-tap"
                >
                  <div className="nl-booking-summary flex items-start justify-between gap-2.5 max-[459px]:grid max-[459px]:grid-cols-[auto_minmax(0,1fr)] max-[459px]:gap-x-2 max-[459px]:gap-y-1">
                    <span className="nl-booking-time text-[18px] font-extrabold tabular-nums whitespace-nowrap text-[var(--nl-ink)] max-[459px]:col-start-1 max-[459px]:row-start-1">
                      {formatTime(o.st)}
                    </span>

                    <div className="nl-booking-identity min-w-0 flex-1 max-[459px]:col-span-2 max-[459px]:row-start-2">
                      <div className="nl-booking-customer text-[16px] font-bold leading-snug break-words">
                        {o.cu || `Booking #${o.id}`}
                      </div>
                      <div className="nl-booking-cleaners text-[13px] text-[var(--nl-muted)] flex flex-wrap items-center gap-1.5">
                        <span className="min-w-0 break-words">{whoText}</span>
                        {o.rec || o.src === "projected" || o.src === "post" ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#0EC0E0]/15 text-[#086A80] dark:text-[#46D3EC] text-[11px] font-semibold break-words">
                            <Sparkles className="w-3 h-3 flex-none" aria-hidden="true" />
                            {o.src === "post"
                              ? "adiada"
                              : o.src === "projected"
                                ? o.fq || "recorrente"
                                : "recorrente fixa"}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div
                      style={{ backgroundColor: meta.hex }}
                      className="nl-booking-status flex-none rounded-xl px-2.5 py-1.5 text-white text-center shadow-xs max-[459px]:col-start-2 max-[459px]:row-start-1 max-[459px]:justify-self-end max-[459px]:px-2"
                    >
                      <span className="block text-[12px] font-bold leading-tight whitespace-nowrap max-[459px]:text-[11px]">
                        {meta.label}
                      </span>
                      {subText ? (
                        <span className="block text-[10px] font-medium opacity-95 tabular-nums whitespace-nowrap mt-0.5">
                          {subText}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {/* Payment pill & inline step timestamps */}
                  {(pay || (s.st === "done" && !/\bcc\b/i.test(o.pm || "")) || s.ps.length > 0) && (
                    <div className="mt-2.5 pt-2 border-t border-[var(--nl-border)]/70 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px]">
                      {pay ? (
                        <span className="inline-flex max-w-full min-w-0 items-center whitespace-normal break-words px-2 py-0.5 rounded-lg font-semibold bg-[#1F9D5A]/15 text-[#147A43] dark:text-[#5BE397]">
                          Cliente pagou {paySummary}
                        </span>
                      ) : s.st === "done" && !/\bcc\b/i.test(o.pm || "") ? (
                        <span className="inline-flex max-w-full min-w-0 items-center whitespace-normal break-words px-2 py-0.5 rounded-lg font-semibold bg-[#E2701A]/15 text-[#B5540E] dark:text-[#FF9E57]">
                          Ainda sem pagamento registrado
                        </span>
                      ) : null}

                      {s.ps.map((p, idx) => (
                        <span
                          key={`${p.w}-${idx}`}
                          className="inline-flex flex-wrap items-center gap-x-2.5 text-[var(--nl-ink)] tabular-nums"
                        >
                          {p.otw ? (
                            <span>
                              <i className="not-italic text-[var(--nl-muted)]">On the way</i>{" "}
                              {fmtTs(p.otw)}
                            </span>
                          ) : null}
                          {p.in ? (
                            <span>
                              <i className="not-italic text-[var(--nl-muted)]">Chegou</i>{" "}
                              {fmtTs(p.in)}
                              {o.st != null && etParts(p.in).min - o.st > 10
                                ? ` (+${etParts(p.in).min - o.st})`
                                : ""}
                            </span>
                          ) : null}
                          {p.out ? (
                            <span>
                              <i className="not-italic text-[var(--nl-muted)]">Saiu</i>{" "}
                              {fmtTs(p.out)}
                            </span>
                          ) : null}
                        </span>
                      ))}
                    </div>
                  )}
                </button>

                <div className="px-3.5 pb-3">
                  <div
                    role="group"
                    aria-label="Confirmação da reserva"
                    className="grid grid-cols-3 gap-1.5"
                  >
                    {CONFIRMATION_OPTIONS.map((opt) => {
                      const current = confirmations[o.k]?.status ?? "pending";
                      const active = current === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => void onSetConfirmation(o.k, opt.id)}
                          className={`min-h-[44px] rounded-xl border text-[11px] font-bold nl-tap ${
                            active
                              ? opt.active
                              : "border-[var(--nl-border)] bg-[var(--nl-surface)] text-[var(--nl-muted)]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[10.5px] text-[var(--nl-muted)] mt-1 leading-snug">
                    Só marca a confirmação da equipe; não altera a reserva.
                  </p>
                </div>

                {/* Expanded Detail Drawer */}
                {isExpanded ? (
                  <div className="nl-drawer-open bg-[var(--nl-surface-muted)] border-t border-[var(--nl-border)] p-3.5 space-y-3.5 text-[13.5px]">
                    <div className="grid grid-cols-1 gap-3">
                      {/* Cleaning Info */}
                      <div>
                        <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--nl-muted)] mb-1">
                          Limpeza
                        </h3>
                        <p className="font-semibold tabular-nums">
                          {formatTime(o.st)}
                          {o.en ? ` – ${formatTime(o.en)}` : ""}
                          {o.id ? ` · #${o.id}` : ""}
                        </p>
                        {o.sv || o.fq ? (
                          <p className="text-[var(--nl-muted)]">
                            {[o.sv, o.fq].filter(Boolean).join(" · ")}
                          </p>
                        ) : null}
                        {o.to || o.pm ? (
                          <p className="font-medium mt-0.5">
                            {[o.to, o.pm].filter(Boolean).join(" · ")}
                          </p>
                        ) : null}
                        {s.noOtw ? (
                          <p className="text-[#D93636] font-medium mt-1">
                            Booking Koala avisou às {fmtTs(s.noOtw)}: ninguém marcou On the way.
                          </p>
                        ) : null}
                        {s.noIn ? (
                          <p className="text-[#D93636] font-medium mt-0.5">
                            Booking Koala avisou às {fmtTs(s.noIn)}: ninguém fez clock in.
                          </p>
                        ) : null}
                      </div>

                      {/* Cleaners Progress */}
                      <div>
                        <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--nl-muted)] mb-1">
                          Cleaners
                        </h3>
                        {s.ps.length > 0 ? (
                          <div className="space-y-1">
                            {s.ps.map((p, idx) => (
                              <p key={`${p.w}-${idx}`} className="tabular-nums">
                                <b>{p.w}</b>
                                {teams[p.w] ? ` · ${teams[p.w]}` : ""}: On the way{" "}
                                {fmtTs(p.otw)} · chegou {fmtTs(p.in)} · saiu {fmtTs(p.out)} ·{" "}
                                {p.in
                                  ? formatDuration(((p.out || nowMs) - p.in) / 60_000) +
                                    (p.out ? "" : " até agora")
                                  : "–"}
                              </p>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[var(--nl-muted)]">
                            Ninguém marcou On the way ou clock in ainda.
                          </p>
                        )}
                      </div>

                      {/* Client + Payment Entry */}
                      <div className="space-y-2">
                        <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--nl-muted)]">
                          Cliente & Pagamento
                        </h3>
                        {pay ? (
                          <p className="text-[#147A43] dark:text-[#5BE397] font-semibold">
                            Pagou{" "}
                            {pay.p
                              .map(
                                (p) =>
                                  `${p.amt} por ${p.d}${
                                    p.man
                                      ? " (marcado)"
                                      : ` · ${p.cu}, ${relativeWhen(p.t, nowMs)}`
                                  }`,
                              )
                              .join(", ")}
                            {pay.ok ? "" : " · nome parecido, confira"}
                          </p>
                        ) : (
                          <p className="text-[#B5540E] dark:text-[#FF9E57] font-medium">
                            Sem pagamento registrado
                          </p>
                        )}

                        {/* Manual Zelle / Cash / Check entry */}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="Valor $"
                            value={draft.amount}
                            onChange={(e) =>
                              setPayDrafts((prev) => ({
                                ...prev,
                                [o.k]: { ...draft, amount: e.target.value },
                              }))
                            }
                            className="w-28 min-h-[44px] px-3 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-base tabular-nums"
                          />
                          <select
                            value={draft.method}
                            onChange={(e) =>
                              setPayDrafts((prev) => ({
                                ...prev,
                                [o.k]: { ...draft, method: e.target.value },
                              }))
                            }
                            className="min-h-[44px] px-2.5 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-base"
                          >
                            {PAYMENT_METHODS.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={busyKey === o.k}
                            onClick={async () => {
                              const cleaned = draft.amount.replace(/[^0-9.]/g, "");
                              const numeric = Number(cleaned);
                              if (!cleaned || !Number.isFinite(numeric) || numeric <= 0) return;
                              setBusyKey(o.k);
                              try {
                                await onSaveManualPay(o.k, {
                                  a: numeric.toFixed(2),
                                  v: draft.method,
                                  t: Date.now(),
                                });
                              } finally {
                                setBusyKey(null);
                              }
                            }}
                            className="min-h-[44px] px-3.5 rounded-xl bg-[#0A7A92] text-white font-semibold text-sm active:scale-[0.98] disabled:opacity-50"
                          >
                            Marcar pago
                          </button>
                          {manualEntry ? (
                            <button
                              type="button"
                              disabled={busyKey === o.k}
                              onClick={async () => {
                                setBusyKey(o.k);
                                try {
                                  await onSaveManualPay(o.k, null);
                                } finally {
                                  setBusyKey(null);
                                }
                              }}
                              className="min-h-[44px] px-3 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-sm font-medium"
                            >
                              Desfazer
                            </button>
                          ) : null}
                        </div>

                        {/* Contact & Quick Actions */}
                        <div className="flex flex-wrap gap-2 pt-2">
                          {o.ph ? (
                            <a
                              href={`tel:${o.ph.replace(/[^+\d]/g, "")}`}
                              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-sm font-medium"
                            >
                              <Phone className="w-4 h-4 text-[#0A7A92]" aria-hidden="true" />
                              {o.ph}
                            </a>
                          ) : null}
                          {o.ad ? (
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.ad)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-sm font-medium"
                            >
                              <MapPin className="w-4 h-4 text-[#0A7A92]" aria-hidden="true" />
                              <span className="truncate max-w-[230px]">{o.ad}</span>
                            </a>
                          ) : null}
                        </div>

                        {isAdmin ? (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {o.id ? (
                              <a
                                href={`https://northcleaning.bookingkoala.com/admin/booking/reschedule/1/1/${encodeURIComponent(o.id)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-sm font-semibold text-[#0A7A92] dark:text-[#46D3EC]"
                              >
                                <ExternalLink className="w-4 h-4" aria-hidden="true" />
                                Abrir no Booking Koala
                              </a>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs text-[var(--nl-muted)] py-2">
                                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                                Recorrente fixa: entra completa quando chegar o lembrete da véspera.
                              </span>
                            )}

                            <button
                              type="button"
                              disabled={busyKey === o.k}
                              onClick={async () => {
                                setBusyKey(o.k);
                                try {
                                  await onToggleHide(o.k, true);
                                  setExpandedKey(null);
                                } finally {
                                  setBusyKey(null);
                                }
                              }}
                              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-sm font-medium text-[#D93636] nl-tap"
                            >
                              <EyeOff className="w-4 h-4" aria-hidden="true" />
                              Tirar da agenda
                            </button>
                          </div>
                        ) : !o.id ? (
                          <p className="inline-flex items-center gap-1.5 text-xs text-[var(--nl-muted)] pt-1">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            Recorrente fixa da semana.
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
      </div>

      {/* Removed / Unconfirmed Cleanings Section */}
      {goneRows.length > 0 ? (
        <details className="rounded-2xl border border-[var(--nl-border)] bg-[var(--nl-surface)] p-3.5 text-sm text-[var(--nl-muted)]">
          <summary className="cursor-pointer font-semibold flex items-center justify-between list-none min-h-[36px]">
            <span>Saíram da agenda deste dia ({goneRows.length})</span>
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          </summary>
          <ul className="mt-2.5 space-y-2 border-t border-[var(--nl-border)] pt-2.5">
            {goneRows.map((o) => {
              const canRestore = hiddenBookings[o.k] === 1 || !o.gone;
              return (
                <li
                  key={o.k}
                  className="flex flex-wrap items-center justify-between gap-2 text-[13px]"
                >
                  <div>
                    <b className="text-[var(--nl-ink)] tabular-nums">
                      {formatTime(o.st)}
                    </b>{" "}
                    <span className="text-[var(--nl-ink)] font-medium">
                      {o.cu || `#${o.id}`}
                    </span>{" "}
                    — {getGoneReason(o, hiddenBookings)}
                  </div>
                  {isAdmin && canRestore ? (
                    <button
                      type="button"
                      disabled={busyKey === o.k}
                      onClick={async () => {
                        setBusyKey(o.k);
                        try {
                          await onToggleHide(o.k, false);
                        } finally {
                          setBusyKey(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface-muted)] text-[var(--nl-ink)] text-xs font-semibold nl-tap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      Voltar pra agenda
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
