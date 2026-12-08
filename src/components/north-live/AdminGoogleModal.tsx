"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  BellRing,
  CheckCircle2,
  LogOut,
  Megaphone,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { PushClientCapabilities } from "@/lib/client/push-client";
import { useAnimatedModal } from "@/lib/client/use-animated-modal";
import { formatTime, relativeWhen } from "@/lib/north-live/time";
import type { ManagedUserPublic, RecurringRule } from "@/lib/north-live/types";
import { GoogleLogoIcon } from "./BrandLogo";

interface AdminGoogleModalProps {
  open: boolean;
  onClose: () => void;
  userEmail: string;
  role: "admin" | "team";
  gmailConnected: boolean;
  gmailEmail: string | null;
  lastSyncAt: number | null;
  recurring: RecurringRule[];
  pushCaps: PushClientCapabilities;
  onEnablePush: (forceNew?: boolean) => Promise<{ ok: boolean; error?: string }>;
  onTestPush: () => Promise<void>;
  onSendBroadcast: (payload: {
    title: string;
    message: string;
    audience: "team" | "all";
  }) => Promise<{
    sent: number;
    totalTargets: number;
    whatsapp?: { configured: boolean; ok: boolean; error?: string };
  }>;
  onTriggerFullSync: () => Promise<void>;
  onDisconnectGmail: () => Promise<void>;
  onSaveRecurring: (items: RecurringRule[]) => Promise<void>;
  onOpenTeams: () => void;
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

const PWA_HINT_DISMISSED_KEY = "nl_pwa_hint_dismissed";

export function AdminGoogleModal({
  open,
  onClose,
  userEmail,
  role,
  gmailConnected,
  gmailEmail,
  lastSyncAt,
  recurring,
  pushCaps,
  onEnablePush,
  onTestPush,
  onSendBroadcast,
  onTriggerFullSync,
  onDisconnectGmail,
  onSaveRecurring,
  onOpenTeams,
  onLogout,
}: AdminGoogleModalProps) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackIsError, setFeedbackIsError] = useState(false);

  const [newCustomer, setNewCustomer] = useState("");
  const [newWd, setNewWd] = useState(1);
  const [newTime, setNewTime] = useState("09:00");
  const [noticeTitle, setNoticeTitle] = useState("");
  const [noticeMessage, setNoticeMessage] = useState("");
  const [pwaHintDismissed, setPwaHintDismissed] = useState(false);
  const [hintOffsetX, setHintOffsetX] = useState(0);
  const [hintDismissing, setHintDismissing] = useState(false);
  const [managedUsers, setManagedUsers] = useState<ManagedUserPublic[]>([]);
  const [usersBusy, setUsersBusy] = useState(false);
  const [usersFeedback, setUsersFeedback] = useState<string | null>(null);
  const [usersFeedbackError, setUsersFeedbackError] = useState(false);
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const swipeStartRef = useRef<{ x: number; y: number; dragging: boolean } | null>(null);
  const { mounted, closing } = useAnimatedModal(open, onClose);

  useEffect(() => {
    if (open && role === "admin") {
      void loadUsers();
    }
  }, [open, role]);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(PWA_HINT_DISMISSED_KEY) === "1") {
        setPwaHintDismissed(true);
      }
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  if (!mounted) return null;

  const isAdmin = role === "admin";

  async function loadUsers() {
    try {
      const res = await fetch("/api/config/users", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { users?: ManagedUserPublic[] };
      setManagedUsers(json.users || []);
    } catch {
      // Keep the last known list.
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setUsersBusy(true);
    setUsersFeedback(null);
    try {
      const res = await fetch("/api/config/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: newUserEmail.trim(),
          password: newUserPassword,
        }),
      });
      const json = (await res.json()) as { error?: string; users?: ManagedUserPublic[] };
      if (!res.ok) {
        setUsersFeedbackError(true);
        setUsersFeedback(json.error || "Não foi possível criar o usuário.");
        return;
      }
      setManagedUsers(json.users || []);
      setNewUserEmail("");
      setNewUserPassword("");
      setUsersFeedbackError(false);
      setUsersFeedback("Acesso criado com sucesso.");
    } catch {
      setUsersFeedbackError(true);
      setUsersFeedback("Erro de conexão.");
    } finally {
      setUsersBusy(false);
    }
  }

  async function handleDeleteUser(email: string) {
    if (!window.confirm(`Remover o acesso de ${email}?`)) return;
    setUsersBusy(true);
    setUsersFeedback(null);
    try {
      const res = await fetch("/api/config/users", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const json = (await res.json()) as { error?: string; users?: ManagedUserPublic[] };
      if (!res.ok) {
        setUsersFeedbackError(true);
        setUsersFeedback(json.error || "Não foi possível remover.");
        return;
      }
      setManagedUsers(json.users || []);
      setUsersFeedbackError(false);
      setUsersFeedback("Acesso removido.");
    } catch {
      setUsersFeedbackError(true);
      setUsersFeedback("Erro de conexão.");
    } finally {
      setUsersBusy(false);
    }
  }

  function dismissPwaHint(direction = 1) {
    setHintDismissing(true);
    setHintOffsetX(direction >= 0 ? 320 : -320);
    try {
      window.localStorage.setItem(PWA_HINT_DISMISSED_KEY, "1");
    } catch {
      // Ignore storage restrictions
    }
    window.setTimeout(() => {
      setPwaHintDismissed(true);
      setHintDismissing(false);
      setHintOffsetX(0);
    }, 180);
  }

  function startHintSwipe(clientX: number, clientY: number) {
    if (hintDismissing) return;
    swipeStartRef.current = { x: clientX, y: clientY, dragging: false };
  }

  function moveHintSwipe(clientX: number, clientY: number) {
    const start = swipeStartRef.current;
    if (!start || hintDismissing) return;
    const dx = clientX - start.x;
    const dy = clientY - start.y;
    if (!start.dragging) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
        start.dragging = true;
      } else if (Math.abs(dy) > 12) {
        swipeStartRef.current = null;
        setHintOffsetX(0);
        return;
      } else {
        return;
      }
    }
    setHintOffsetX(dx);
  }

  function endHintSwipe() {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || !start.dragging) {
      setHintOffsetX(0);
      return;
    }
    if (Math.abs(hintOffsetX) >= 72) {
      dismissPwaHint(hintOffsetX >= 0 ? 1 : -1);
    } else {
      setHintOffsetX(0);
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

        <div className="flex-1 overflow-y-auto no-scrollbar space-y-4">
          {/* Google Gmail OAuth Card */}
          {isAdmin ? (
            <section className="rounded-2xl bg-[#0A2E3C] text-white p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#46D3EC]">
                  Integração Gmail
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
                  <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setFeedback(null);
                        setFeedbackIsError(false);
                        try {
                          await onTriggerFullSync();
                          setFeedback("Histórico completo sincronizado!");
                        } catch (e) {
                          setFeedbackIsError(true);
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
            </section>
          ) : null}

          {/* Team assignment (moved out of the header) */}
          {isAdmin ? (
            <section className="rounded-2xl border border-[var(--nl-border)] bg-[var(--nl-surface-muted)]/40 p-3.5 space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#0A2E3C] text-[#0EC0E0] flex items-center justify-center flex-none">
                  <Users className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold leading-tight">Equipes & Escalas</h3>
                  <p className="text-[11.5px] text-[var(--nl-muted)]">
                    Defina a equipe de cada cleaner e revise as rotas da semana.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenTeams}
                className="w-full min-h-[44px] rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] font-semibold text-xs inline-flex items-center justify-center gap-1.5 nl-tap"
              >
                <Users className="w-4 h-4" aria-hidden="true" />
                Configurar equipes
              </button>
            </section>
          ) : null}

          {/* Broadcast Notification Post to Team */}
          {isAdmin ? (
            <section className="rounded-2xl border border-[#0EC0E0]/35 bg-[#0EC0E0]/8 p-3.5 space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#0A2E3C] text-[#0EC0E0] flex items-center justify-center flex-none">
                  <Megaphone className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold leading-tight">
                    Enviar Aviso / Push
                  </h3>
                  <p className="text-[11.5px] text-[var(--nl-muted)]">
                    Publica em Alertas, envia push aos celulares e dispara no grupo do WhatsApp.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <input
                  type="text"
                  maxLength={80}
                  value={noticeTitle}
                  onChange={(e) => setNoticeTitle(e.target.value)}
                  placeholder="Título (opcional · ex.: Atenção na rota)"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-base"
                />
                <textarea
                  rows={2}
                  maxLength={300}
                  value={noticeMessage}
                  onChange={(e) => setNoticeMessage(e.target.value)}
                  placeholder="Escreva a notificação para a equipe…"
                  className="w-full px-3 py-2.5 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-base resize-none"
                />

                <button
                  type="button"
                  disabled={busy || !noticeMessage.trim()}
                  onClick={async () => {
                    setBusy(true);
                    setFeedback(null);
                    setFeedbackIsError(false);
                    try {
                      const res = await onSendBroadcast({
                        title: noticeTitle.trim(),
                        message: noticeMessage.trim(),
                        audience: "all",
                      });
                      setNoticeTitle("");
                      setNoticeMessage("");
                      const waFailed = Boolean(res.whatsapp && !res.whatsapp.ok);
                      setFeedbackIsError(waFailed);
                      const waText = res.whatsapp?.ok
                        ? " e enviado no grupo do WhatsApp"
                        : res.whatsapp?.configured
                          ? ` (falha no WhatsApp: ${res.whatsapp.error || "erro desconhecido"})`
                          : " (WhatsApp UAZAPI não configurado)";
                      setFeedback(
                        res.sent > 0
                          ? `Aviso entregue no app, para ${res.sent} aparelho(s)${waText}!`
                          : `Aviso publicado nos Alertas${waText}!`,
                      );
                    } catch (err) {
                      setFeedbackIsError(true);
                      setFeedback(
                        err instanceof Error ? err.message : "Erro ao enviar notificação.",
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-[#0A7A92] hover:bg-[#086A80] text-white font-bold text-xs inline-flex items-center justify-center gap-2 nl-tap disabled:opacity-50"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  {busy ? "Enviando…" : "Enviar Notificação Agora"}
                </button>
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
                      className="w-11 h-11 rounded-lg flex items-center justify-center text-[#D93636] hover:bg-[#D93636]/10"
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
                  className="min-h-[44px] px-3 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-base"
                />
                <div className="grid grid-cols-[minmax(0,1fr)_104px] gap-2">
                  <select
                    value={newWd}
                    onChange={(e) => setNewWd(Number(e.target.value))}
                    className="w-full min-h-[44px] px-2.5 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-base"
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
                    className="w-full min-h-[44px] px-2.5 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-base"
                  />
                  <button
                    type="button"
                    disabled={busy || !newCustomer.trim()}
                    onClick={handleAddRecurring}
                    className="col-span-2 w-full min-h-[44px] px-3.5 rounded-xl bg-[#0A7A92] text-white font-semibold text-xs inline-flex items-center justify-center gap-1 disabled:opacity-50"
                  >
                    <Plus className="w-4 h-4" />
                    Adicionar recorrente
                  </button>
                </div>
              </div>
            </section>
          ) : null}

          {/* Admin-managed user accounts */}
          {isAdmin ? (
            <section className="rounded-2xl border border-[var(--nl-border)] bg-[var(--nl-surface-muted)]/40 p-3.5 space-y-2.5">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0A7A92]" aria-hidden="true" />
                <h3 className="text-sm font-bold">Usuários com Acesso</h3>
              </div>
              <p className="text-xs text-[var(--nl-muted)]">
                Cada pessoa entra com o próprio e-mail e senha. Só o administrador principal
                conecta o Gmail; os demais acessos são da equipe.
              </p>

              <div className="space-y-1.5">
                {managedUsers.length === 0 ? (
                  <p className="text-xs text-[var(--nl-muted)]">
                    Nenhum usuário cadastrado além do administrador principal.
                  </p>
                ) : (
                  managedUsers.map((u) => (
                    <div
                      key={u.email}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[var(--nl-surface)] border border-[var(--nl-border)] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <b className="text-xs block break-words leading-snug">{u.email}</b>
                        <span className="text-[11px] text-[var(--nl-muted)]">
                          Acesso da equipe · sem Gmail
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={usersBusy}
                        aria-label={`Remover ${u.email}`}
                        onClick={() => void handleDeleteUser(u.email)}
                        className="w-11 h-11 rounded-lg flex items-center justify-center text-[#D93636] hover:bg-[#D93636]/10 disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleCreateUser} className="space-y-2 pt-1">
                <input
                  type="email"
                  required
                  autoComplete="off"
                  placeholder="email@pessoa.com"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-base"
                />
                <div className="flex gap-2">
                  <input
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    placeholder="Senha (mín. 6)"
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] text-base"
                  />
                </div>
                <button
                  type="submit"
                  disabled={usersBusy || !newUserEmail.trim() || newUserPassword.length < 6}
                  className="w-full min-h-[44px] rounded-xl bg-[#0A7A92] text-white font-semibold text-xs inline-flex items-center justify-center gap-1 disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Criar acesso
                </button>
              </form>

              {usersFeedback ? (
                <p
                  className={`text-xs font-semibold ${
                    usersFeedbackError ? "text-[#D93636]" : "text-[#0A7A92]"
                  }`}
                >
                  {usersFeedback}
                </p>
              ) : null}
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
                      setFeedbackIsError(false);
                      try {
                        const r = await onEnablePush();
                        setFeedbackIsError(!r.ok);
                        setFeedback(r.ok ? "Notificações ativadas!" : r.error || "Não foi possível ativar.");
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="flex-1 min-h-[44px] rounded-xl bg-[#0A7A92] text-white font-semibold text-xs"
                  >
                    Permitir Notificações
                  </button>
                ) : (
                  <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2 w-full">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setFeedback(null);
                        setFeedbackIsError(false);
                        try {
                          await onTestPush();
                          setFeedback("Notificação de teste enviada!");
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="min-h-[44px] rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] font-semibold text-xs"
                    >
                      Testar Notificação Agora
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setFeedback(null);
                        setFeedbackIsError(false);
                        try {
                          const r = await onEnablePush(true);
                          setFeedbackIsError(!r.ok);
                          setFeedback(
                            r.ok
                              ? "Push reativado neste aparelho."
                              : r.error || "Não foi possível reativar.",
                          );
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="min-h-[44px] rounded-xl border border-[var(--nl-border)] bg-[var(--nl-surface)] font-semibold text-xs"
                    >
                      Reativar push
                    </button>
                  </div>
                )}
              </div>
            ) : null}
          </section>

          {/* iPhone PWA Install Hint */}
          {!pwaHintDismissed ? (
            <section
              onTouchStart={(e) => {
                if (e.touches[0]) startHintSwipe(e.touches[0].clientX, e.touches[0].clientY);
              }}
              onTouchMove={(e) => {
                if (e.touches[0]) moveHintSwipe(e.touches[0].clientX, e.touches[0].clientY);
              }}
              onTouchEnd={endHintSwipe}
              onTouchCancel={endHintSwipe}
              onPointerDown={(e) => {
                if (e.pointerType === "mouse" && e.button !== 0) return;
                if ((e.target as HTMLElement)?.closest("button")) return;
                startHintSwipe(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (e.pointerType === "mouse" && e.buttons === 0) return;
                moveHintSwipe(e.clientX, e.clientY);
              }}
              onPointerUp={endHintSwipe}
              onPointerCancel={endHintSwipe}
              style={{
                transform: `translate3d(${hintOffsetX}px, 0, 0)`,
                opacity: hintDismissing ? 0 : Math.max(0.25, 1 - Math.abs(hintOffsetX) / 220),
                transition: swipeStartRef.current?.dragging
                  ? "none"
                  : "transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease",
              }}
              className="relative rounded-2xl border border-[var(--nl-border)] bg-[var(--nl-surface-muted)]/40 p-3.5 pr-12 flex items-start gap-3 touch-pan-y select-none cursor-grab active:cursor-grabbing"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  dismissPwaHint(1);
                }}
                aria-label="Descartar aviso de instalação"
                className="absolute top-0 right-0 w-11 h-11 rounded-full flex items-center justify-center text-[var(--nl-muted)] hover:text-[var(--nl-ink)] hover:bg-[var(--nl-surface-muted)] nl-tap-sm"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <Smartphone className="w-5 h-5 text-[#0A7A92] flex-none mt-0.5" aria-hidden="true" />
              <div className="text-xs text-[var(--nl-muted)] leading-relaxed">
                <b className="text-[var(--nl-ink)] block mb-0.5">
                  Instalar no iPhone como App
                </b>
                No Safari, toque em <b>Compartilhar</b> e escolha{" "}
                <b>Adicionar à Tela de Início</b> para abrir o North Live em tela cheia com o ícone oficial da North Cleaning ATL.
              </div>
            </section>
          ) : null}

          {feedback ? (
            <p
              className={`text-xs text-center font-semibold ${
                feedbackIsError
                  ? "text-[#D93636] dark:text-[#FF8A80]"
                  : "text-[#0A7A92] dark:text-[#46D3EC]"
              }`}
            >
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
