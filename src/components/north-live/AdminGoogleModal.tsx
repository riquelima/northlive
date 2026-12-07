"use client";

import React, { useState } from "react";
import {
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";
import type { PushClientCapabilities } from "@/lib/client/push-client";
import { useAnimatedModal } from "@/lib/client/use-animated-modal";
import { formatTime, relativeWhen } from "@/lib/north-live/time";
import type { RecurringRule } from "@/lib/north-live/types";
import { GoogleLogoIcon } from "./BrandLogo";

interface AdminGoogleModalProps {
  open: boolean;
  onClose: () => void;
  userEmail: string;
  role: "admin" | "team";
  gmailConnected: boolean;
  gmailEmail: string | null;
  lastSyncAt: number | null;
  oauthConfigured: boolean;
  oauthRedirectUri: string;
  storageMode: "supabase" | "local";
  recurring: RecurringRule[];
  pushCaps: PushClientCapabilities;
  onEnablePush: () => Promise<{ ok: boolean; error?: string }>;
  onTestPush: () => Promise<void>;
  onTriggerFullSync: () => Promise<void>;
  onSaveRefreshToken: (token: string) => Promise<void>;
  onDisconnectGmail: () => Promise<void>;
  onSaveRecurring: (items: RecurringRule[]) => Promise<void>;
  onLogout: () => Promise<void>;
}

const WEEKDAY_NAMES = [
  "Domingo",
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
];

export function AdminGoogleModal({
  open,
  onClose,
  userEmail,
  role,
  gmailConnected,
  gmailEmail,
  lastSyncAt,
  oauthConfigured,
  oauthRedirectUri,
  storageMode,
  recurring,
  pushCaps,
  onEnablePush,
  onTestPush,
  onTriggerFullSync,
  onSaveRefreshToken,
  onDisconnectGmail,
  onSaveRecurring,
  onLogout,
}: AdminGoogleModalProps) {
  const [copiedUri, setCopiedUri] = useState(false);
  const [copiedEnvToken, setCopiedEnvToken] = useState(false);
  const [showTokenInput, setShowTokenInput] = useState(false);
  const [manualToken, setManualToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [newCustomer, setNewCustomer] = useState("");
  const [newWd, setNewWd] = useState(1);
  const [newTime, setNewTime] = useState("09:00");
  const { mounted, closing } = useAnimatedModal(open, onClose);

  if (!mounted) return null;

  const isAdmin = role === "admin";

  async function handleCopyRedirect() {
    try {
      await navigator.clipboard.writeText(oauthRedirectUri);
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  }

  async function handleCopyRefreshEnv() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/auth/google/export-env", { method: "POST" });
      const json = (await res.json()) as { envSnippet?: string; error?: string };
      if (!res.ok || !json.envSnippet) {
        setFeedback(json.error || "Não foi possível obter o Refresh Token.");
        return;
      }
      await navigator.clipboard.writeText(json.envSnippet);
      setCopiedEnvToken(true);
      setFeedback("GOOGLE_REFRESH_TOKEN copiado para colar no .env ou na Vercel!");
      setTimeout(() => setCopiedEnvToken(false), 2500);
    } catch {
      setFeedback("Erro ao copiar token.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddRecurring() {
    const cu = newCustomer.trim();
    if (!cu) return;
    const [hStr, mStr] = newTime.split(":");
    const st = Number(hStr) * 60 + Number(mStr);
    if (Number.isNaN(st)) return;

    setBusy(true);
    setFeedback(null);
    try {
      const next: RecurringRule[] = [
        ...recurring,
        {
          id: `rec-${Date.now()}`,
          cu,
          wd: newWd,
          st,
          en: Math.min(st + 60, 1439),
        },
      ];
      await onSaveRecurring(next);
      setNewCustomer("");
      setFeedback("Recorrente adicionada!");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Erro ao salvar.");
    } finally {
      setBusy(false);
    }
  }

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
      aria-labelledby="admin-dlg-title"
    >
      <div
        className={`w-full max-w-[480px] rounded-t-3xl sm:rounded-3xl bg-[var(--nl-surface)] border border-[var(--nl-border)] p-5 pt-3 sm:pt-5 pb-[max(22px,env(safe-area-inset-bottom))] shadow-2xl max-h-[90dvh] flex flex-col ${
          closing ? "nl-sheet-out" : "nl-sheet-in"
        }`}
      >
        <div
          aria-hidden="true"
          className="w-10 h-1 rounded-full bg-[var(--nl-border)] mx-auto mb-3 sm:hidden"
        />
        {/* Header */}
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#0A2E3C] text-[#0EC0E0] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="admin-dlg-title" className="text-lg font-bold leading-tight">
                {isAdmin ? "Admin & Conexão Google" : "Conta da Equipe"}
              </h2>
              <p className="text-xs text-[var(--nl-muted)]">{userEmail}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configurações"
            className="w-11 h-11 rounded-xl flex items-center justify-center hover:bg-[var(--nl-surface-muted)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-4 pr-0.5">
          {/* Google Gmail OAuth Card */}
          {isAdmin ? (
            <section className="rounded-2xl bg-[#0A2E3C] text-white p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#46D3EC]">
                  Integração Gmail (Ao Vivo)
                </span>
                {gmailConnected ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#1F9D5A]/25 text-[#7EF0A8] text-xs font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Conectado
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#E2701A]/25 text-[#FFD29D] text-xs font-semibold">
                    Pendente
                  </span>
                )}
              </div>

              {gmailConnected ? (
                <div className="text-sm space-y-1">
                  <p className="font-semibold">
                    Conta: {gmailEmail || "Gmail autorizado (Refresh Token ativo)"}
                  </p>
                  <p className="text-xs text-[#B3C8D1]">
                    Última atualização:{" "}
                    {lastSyncAt ? relativeWhen(lastSyncAt) : "Aguardando primeira leitura"}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-[#D7E5EA] leading-relaxed">
                  Conecte a conta Google da North Cleaning uma única vez. Os dados do Booking Koala, Square e Venmo sobem automaticamente na hora.
                </p>
              )}

              <div className="flex flex-col gap-2 pt-1">
                <a
                  href="/api/auth/google"
                  className="w-full min-h-[48px] rounded-xl bg-white hover:bg-[#F4FAFD] text-[#12222A] font-bold text-sm flex items-center justify-center gap-2.5 shadow-md active:scale-[0.99] transition"
                >
                  <GoogleLogoIcon className="w-5 h-5" />
                  {gmailConnected ? "Reconectar / Trocar Conta Google" : "Logar com Google (Conectar Gmail)"}
                </a>

                {gmailConnected ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setFeedback(null);
                        try {
                          await onTriggerFullSync();
                          setFeedback("Histórico completo sincronizado!");
                        } catch (e) {
                          setFeedback(e instanceof Error ? e.message : "Erro ao sincronizar.");
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="min-h-[44px] px-3 rounded-xl bg-[#0EC0E0]/20 border border-[#0EC0E0]/40 text-[#46D3EC] font-semibold text-xs flex items-center justify-center gap-1.5"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
                      Ler tudo (60 dias)
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onDisconnectGmail();
                          setFeedback("Gmail desconectado.");
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="min-h-[44px] px-3 rounded-xl bg-white/10 text-[#FFB4AB] font-semibold text-xs"
                    >
                      Desconectar
                    </button>
                  </div>
                ) : null}
              </div>

              {/* Redirect URI & Optional Direct Refresh Token */}
              <div className="pt-2 border-t border-white/10 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#B3C8D1]">
                  <span>Redirect URI OAuth:</span>
                  <button
                    type="button"
                    onClick={handleCopyRedirect}
                    className="inline-flex items-center gap-1 text-[#46D3EC] font-semibold"
                  >
                    {copiedUri ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedUri ? "Copiada" : "Copiar URI"}
                  </button>
                </div>
                <code className="block text-[11px] bg-[#06212C] rounded-lg px-2.5 py-1.5 text-[#D7E5EA] break-all">
                  {oauthRedirectUri}
                </code>
                <p className="text-[11px] text-[#B3C8D1]">
                  Armazenamento:{" "}
                  <b className="text-white">
                    {storageMode === "supabase"
                      ? "Supabase Compartilhado (ativo em todas as instâncias)"
                      : "Local (.data/north-live.json — configure Supabase para compartilhar com a Vercel)"}
                  </b>
                </p>
                {gmailConnected ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleCopyRefreshEnv}
                    className="w-full min-h-[40px] rounded-xl bg-[#0EC0E0]/15 border border-[#0EC0E0]/35 text-[#46D3EC] font-semibold text-xs inline-flex items-center justify-center gap-1.5"
                  >
                    {copiedEnvToken ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedEnvToken
                      ? "GOOGLE_REFRESH_TOKEN copiado!"
                      : "Copiar GOOGLE_REFRESH_TOKEN (p/ Vercel & localhost)"}
                  </button>
                ) : null}
                {!oauthConfigured ? (
                  <p className="text-[11px] text-[#FFB4AB]">
                    Aviso: defina GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no servidor.
                  </p>
                ) : null}

                <button
                  type="button"
                  onClick={() => setShowTokenInput((v) => !v)}
                  className="text-xs font-semibold text-[#46D3EC] underline underline-offset-2 pt-1"
                >
                  {showTokenInput
                    ? "Ocultar campo de Refresh Token"
                    : "Já tenho o Refresh Token (colar direto)"}
                </button>

                {showTokenInput ? (
                  <div className="space-y-2 pt-1">
                    <input
                      type="password"
                      value={manualToken}
                      onChange={(e) => setManualToken(e.target.value)}
                      placeholder="1//0g..."
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[#06212C] border border-[#1D6480] text-white text-base"
                    />
                    <button
                      type="button"
                      disabled={busy || !manualToken.trim()}
                      onClick={async () => {
                        setBusy(true);
                        setFeedback(null);
                        try {
                          await onSaveRefreshToken(manualToken);
                          setManualToken("");
                          setShowTokenInput(false);
                          setFeedback("Token validado e e-mails sincronizados!");
                        } catch (e) {
                          setFeedback(e instanceof Error ? e.message : "Token inválido.");
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="w-full min-h-[44px] rounded-xl bg-[#0EC0E0] text-[#06212C] font-bold text-sm disabled:opacity-50"
                    >
                      Validar Token e Subir Dados
                    </button>
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}

          {/* Fixed Recurring Bookings (Naturalbody SPA, etc.) */}
          {isAdmin ? (
            <section className="rounded-2xl border border-[var(--nl-border)] bg-[var(--nl-surface-muted)]/40 p-3.5 space-y-2.5">
              <div>
                <h3 className="text-sm font-bold">Recorrentes Fixas (Semana)</h3>
                <p className="text-xs text-[var(--nl-muted)]">
                  Mostra clientes fixos nos próximos dias até chegar o lembrete da véspera.
                </p>
              </div>

              <div className="space-y-1.5">
                {recurring.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[var(--nl-surface)] border border-[var(--nl-border)] px-3 py-2 text-xs"
                  >
                    <div>
                      <b className="text-sm block">{rule.cu}</b>
                      <span className="text-[var(--nl-muted)]">
                        {WEEKDAY_NAMES[rule.wd]} · {formatTime(rule.st)}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Remover ${rule.cu}`}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onSaveRecurring(
                            recurring.filter((r) => r.id !== rule.id),
                          );
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="w-10 h-10 rounded-lg flex items-center justify-center text-[#D93636] hover:bg-[#D93636]/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2 pt-1">
                <input
                  type="text"
                  placeholder="Cliente recorrente (ex.: Guadalupe Zamudio)"
                  value={newCustomer}
                  onChange={(e) => setNewCustomer(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-base"
                />
                <div className="flex gap-2">
                  <select
                    value={newWd}
                    onChange={(e) => setNewWd(Number(e.target.value))}
                    className="flex-1 min-h-[42px] px-2.5 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-base"
                  >
                    {WEEKDAY_NAMES.map((day, idx) => (
                      <option key={day} value={idx}>
                        {day}
                      </option>
                    ))}
                  </select>
                  <input
                    type="time"
                    value={newTime}
                    onChange={(e) => setNewTime(e.target.value)}
                    className="w-32 min-h-[42px] px-2.5 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-base"
                  />
                  <button
                    type="button"
                    disabled={busy || !newCustomer.trim()}
                    onClick={handleAddRecurring}
                    className="min-h-[42px] px-3.5 rounded-xl bg-[#0A7A92] text-white font-semibold text-xs inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Plus className="w-4 h-4" />
                    Add
                  </button>
                </div>
              </div>
            </section>
          ) : null}

          {/* Real-Time Push Notifications Control */}
          <section className="rounded-2xl border border-[var(--nl-border)] bg-[var(--nl-surface-muted)]/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BellRing className="w-4 h-4 text-[#0A7A92]" aria-hidden="true" />
                <h3 className="text-sm font-bold">Notificações em Tempo Real</h3>
              </div>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                  pushCaps.permission === "granted"
                    ? "bg-[#1F9D5A]/15 text-[#147A43] dark:text-[#5BE397]"
                    : pushCaps.permission === "denied"
                      ? "bg-[#D93636]/15 text-[#D93636]"
                      : "bg-[#0EC0E0]/15 text-[#086A80] dark:text-[#46D3EC]"
                }`}
              >
                {pushCaps.permission === "granted"
                  ? "Ativadas"
                  : pushCaps.permission === "denied"
                    ? "Bloqueadas"
                    : pushCaps.isIos && !pushCaps.isStandalone
                      ? "Instale na Tela"
                      : "Pendente"}
              </span>
            </div>
            <p className="text-xs text-[var(--nl-muted)] leading-relaxed">
              {pushCaps.isIos && !pushCaps.isStandalone
                ? "No iPhone, adicione o app à Tela de Início para habilitar notificações push com a tela bloqueada."
                : "Receba push na hora para cancelamentos, atrasos, pagamentos e novos alertas."}
            </p>
            {pushCaps.supported ? (
              <div className="flex gap-2">
                {pushCaps.permission !== "granted" ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setFeedback(null);
                      try {
                        const r = await onEnablePush();
                        setFeedback(r.ok ? "Notificações ativadas!" : r.error || "Não foi possível ativar.");
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="flex-1 min-h-[42px] rounded-xl bg-[#0A7A92] text-white font-semibold text-xs"
                  >
                    Permitir Notificações
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setFeedback(null);
                      try {
                        await onTestPush();
                        setFeedback("Notificação de teste enviada!");
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="flex-1 min-h-[42px] rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] font-semibold text-xs"
                  >
                    Testar Notificação Agora
                  </button>
                )}
              </div>
            ) : null}
          </section>

          {/* iPhone PWA Install Hint */}
          <section className="rounded-2xl border border-[var(--nl-border)] bg-[var(--nl-surface-muted)]/40 p-3.5 flex items-start gap-3">
            <Smartphone className="w-5 h-5 text-[#0A7A92] flex-none mt-0.5" aria-hidden="true" />
            <div className="text-xs text-[var(--nl-muted)] leading-relaxed">
              <b className="text-[var(--nl-ink)] block mb-0.5">
                Instalar no iPhone como App
              </b>
              No Safari, toque em <b>Compartilhar</b> e escolha{" "}
              <b>Adicionar à Tela de Início</b> para abrir o North Live em tela cheia com o ícone oficial da North Cleaning ATL.
            </div>
          </section>

          {feedback ? (
            <p className="text-xs text-center font-semibold text-[#0A7A92] dark:text-[#46D3EC]">
              {feedback}
            </p>
          ) : null}
        </div>

        <div className="pt-3 mt-3 border-t border-[var(--nl-border)] flex gap-2.5">
          <button
            type="button"
            onClick={onLogout}
            className="flex-1 min-h-[46px] rounded-xl border border-[#D93636]/30 bg-[#D93636]/10 text-[#D93636] font-semibold text-sm inline-flex items-center justify-center gap-1.5 nl-tap"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Sair da conta
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] px-5 rounded-xl bg-[var(--nl-surface-muted)] font-semibold text-sm nl-tap"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
