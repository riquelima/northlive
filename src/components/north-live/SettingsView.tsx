"use client";

import React, { useEffect, useState } from "react";
import {
  BellRing,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Plus,
  RefreshCw,
  Smartphone,
  Trash2,
  Users,
  X,
} from "./fa-icons";
import type { PushClientCapabilities } from "@/lib/client/push-client";
import { useSwipeBack } from "@/lib/client/use-swipe-back";
import { formatTime, relativeWhen } from "@/lib/north-live/time";
import type {
  ActivityItem,
  ManagedUserPublic,
  RecurringRule,
} from "@/lib/north-live/types";
import {
  clearClientErrors,
  getClientErrors,
  getPerf,
} from "@/lib/client/app-health";
import { GoogleLogoIcon } from "./BrandLogo";
import { Download, FileCsv, Fingerprint, Moon, Sun } from "./fa-icons";
import { isPasskeySupported, registerPasskey } from "@/lib/client/webauthn";
import { GlassHero, ScreenTitle } from "./MobileUI";

interface SettingsViewProps {
  onBack: () => void;
  backLabel: string;
  userEmail: string;
  role: "admin" | "team";
  gmailConnected: boolean;
  gmailEmail: string | null;
  lastSyncAt: number | null;
  pushCaps: PushClientCapabilities;
  recurring: RecurringRule[];
  activity?: ActivityItem[];
  storageMode?: string;
  onEnablePush: (forceNew?: boolean) => Promise<{ ok: boolean; error?: string }>;
  onTestPush: () => Promise<void>;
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

export function SettingsView({
  onBack,
  backLabel,
  userEmail,
  role,
  gmailConnected,
  gmailEmail,
  lastSyncAt,
  pushCaps,
  recurring,
  activity = [],
  storageMode = "local",
  onEnablePush,
  onTestPush,
  onTriggerFullSync,
  onDisconnectGmail,
  onSaveRecurring,
  onOpenTeams,
  onLogout,
}: SettingsViewProps) {
  const isAdmin = role === "admin";
  const [view, setView] = useState<"main" | "users">("main");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackIsError, setFeedbackIsError] = useState(false);

  const [newCustomer, setNewCustomer] = useState("");
  const [newWd, setNewWd] = useState(1);
  const [newTime, setNewTime] = useState("09:00");
  const [pwaHintDismissed, setPwaHintDismissed] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [textLarge, setTextLarge] = useState(false);
  const [appVersion, setAppVersion] = useState<string>("—");
  const [clientErrors, setClientErrors] = useState(getClientErrors());
  const [perfEntries, setPerfEntries] = useState(getPerf());
  const [passkeyCount, setPasskeyCount] = useState<number | null>(null);
  const [bioBusy, setBioBusy] = useState(false);
  const [confirmAction, setConfirmAction] = useState<
    | { kind: "disconnect" }
    | { kind: "recurring"; rule: RecurringRule }
    | null
  >(null);
  useSwipeBack(() => setView("main"), { enabled: view === "users" });

  const [managedUsers, setManagedUsers] = useState<ManagedUserPublic[]>([]);
  const [usersBusy, setUsersBusy] = useState(false);
  const [usersFeedback, setUsersFeedback] = useState<string | null>(null);
  const [usersFeedbackError, setUsersFeedbackError] = useState(false);
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");

  useEffect(() => {
    try {
      if (window.localStorage.getItem(PWA_HINT_DISMISSED_KEY) === "1") {
        setPwaHintDismissed(true);
      }
    } catch {
      // Ignore storage restrictions.
    }
    setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
  }, []);

  function applyTheme(next: "dark" | "light") {
    setTheme(next);
    if (next === "light") {
      document.documentElement.dataset.theme = "light";
    } else {
      delete document.documentElement.dataset.theme;
    }
    try {
      window.localStorage.setItem("nl_theme", next);
      const meta = document.querySelector('meta[name="theme-color"]');
      meta?.setAttribute("content", next === "light" ? "#F4FAFD" : "#031E29");
    } catch {
      // Ignore storage restrictions.
    }
  }

  function applyTextSize(large: boolean) {
    setTextLarge(large);
    document.documentElement.classList.toggle("nl-text-large", large);
    try {
      window.localStorage.setItem("nl_text_size", large ? "large" : "normal");
    } catch {
      // Ignore storage restrictions.
    }
  }

  useEffect(() => {
    setTextLarge(document.documentElement.classList.contains("nl-text-large"));
    setClientErrors(getClientErrors());
    setPerfEntries(getPerf());
    fetch("/api/auth/webauthn/credentials", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.credentials) setPasskeyCount(j.credentials.length);
      })
      .catch(() => undefined);
    fetch("/api/version", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.version) setAppVersion(String(j.version));
      })
      .catch(() => undefined);
  }, []);

  function downloadExport(format: "json" | "csv") {
    const a = document.createElement("a");
    a.href = format === "csv" ? "/api/ops/export?format=csv" : "/api/ops/export";
    a.download = format === "csv" ? "north-live-leads.csv" : "north-live-backup.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  useEffect(() => {
    if (view === "users" && isAdmin) {
      void loadUsers();
    }
    document.querySelector("main")?.scrollTo({ top: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, isAdmin]);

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

  function dismissPwaHint() {
    setPwaHintDismissed(true);
    try {
      window.localStorage.setItem(PWA_HINT_DISMISSED_KEY, "1");
    } catch {
      // Ignore storage restrictions.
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
      setFeedbackIsError(false);
      setFeedback("Recorrente adicionada!");
    } catch (err) {
      setFeedbackIsError(true);
      setFeedback(err instanceof Error ? err.message : "Erro ao salvar.");
    } finally {
      setBusy(false);
    }
  }

  if (view === "users") {
    return (
      <div className="flex flex-col gap-4 nl-screen-enter">
        <header className="sticky top-0 z-20 -mx-4 px-4 pt-[max(16px,env(safe-area-inset-top))] pb-2 nl-glass-header nl-subpage-header flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setView("main")}
            className="nl-back-pill nl-press"
            aria-label="Voltar para Configurações"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            Ajustes
          </button>
          <h1 className="nl-headline text-[var(--nl-ink)]">Usuários com Acesso</h1>
          <div className="w-16" />
        </header>

        <ScreenTitle title="Acessos" meta={`${managedUsers.length + 1} ativos`} />

        <GlassHero>
          <div className="flex items-center justify-between gap-2">
            <h2 className="nl-headline text-[var(--nl-ink)]">Novo acesso</h2>
            <Users className="w-5 h-5 text-[var(--nl-bright)]" aria-hidden="true" />
          </div>

          <form onSubmit={handleCreateUser} className="flex flex-col gap-3">
            <label className="w-full flex flex-col gap-1">
              <span className="nl-label text-[var(--nl-muted)]">E-mail do usuário</span>
              <input
                type="email"
                required
                autoComplete="off"
                placeholder="equipe@northcleaningatl.com"
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
                className="nl-input"
              />
            </label>

            <label className="w-full flex flex-col gap-1">
              <span className="nl-label text-[var(--nl-muted)]">
                Senha (mín. 6 caracteres)
              </span>
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                placeholder="Digite uma senha"
                value={newUserPassword}
                onChange={(e) => setNewUserPassword(e.target.value)}
                className="nl-input"
              />
            </label>

            <div className="grid grid-cols-2 nl-seg" role="group" aria-label="Tipo de conta">
              <button type="button" aria-pressed="true" className="nl-seg-btn">
                Administrador
              </button>
              <button
                type="button"
                aria-pressed="false"
                disabled
                className="nl-seg-btn opacity-45"
                title="Todos os acessos criados são de administrador."
              >
                Conta da Equipe
              </button>
            </div>
            <p className="nl-body-sm text-[var(--nl-muted)] -mt-1">
              Novos acessos entram como administrador, com o mesmo acesso ao app,
              ao Gmail conectado e ao financeiro.
            </p>

            <button
              type="submit"
              disabled={usersBusy || !newUserEmail.trim() || newUserPassword.length < 6}
              className="nl-btn-primary w-full min-h-12 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              {usersBusy ? "Criando…" : "Criar acesso"}
            </button>
          </form>

          {usersFeedback ? (
            <p
              className={`nl-body-sm font-semibold ${
                usersFeedbackError ? "text-[var(--nl-danger-text)]" : "text-[var(--nl-success-text)]"
              }`}
            >
              {usersFeedback}
            </p>
          ) : null}
        </GlassHero>

        <section className="flex flex-col gap-2" aria-label="Usuários cadastrados">
          <h2 className="nl-label uppercase tracking-wider text-[var(--nl-muted)] px-1">
            Acessos ativos ({managedUsers.length + 1})
          </h2>
          <div className="nl-card nl-divide overflow-hidden">
            <div className="nl-row flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="nl-title break-words">{userEmail}</p>
                <p className="nl-body-sm text-[var(--nl-soft)]">Administrador · Acesso total</p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--nl-fill)]/20 border border-[var(--nl-primary)]/40 text-[var(--nl-bright)] nl-label">
                Admin
              </span>
            </div>

            {managedUsers.map((u) => (
              <div key={u.email} className="nl-row flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="nl-title break-words">{u.email}</p>
                  <p className="nl-body-sm text-[var(--nl-muted)]">Administrador · acesso total</p>
                </div>
                <button
                  type="button"
                  disabled={usersBusy}
                  aria-label={`Remover ${u.email}`}
                  onClick={() => void handleDeleteUser(u.email)}
                  className="min-h-[36px] px-3 rounded-full bg-[#d93636] text-white nl-label nl-press disabled:opacity-50"
                >
                  Remover
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 nl-screen-enter">
      <header className="sticky top-0 z-20 -mx-4 px-4 pt-[max(16px,env(safe-area-inset-top))] pb-2 nl-glass-header nl-subpage-header flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="nl-back-pill nl-press"
          aria-label={`Voltar para ${backLabel}`}
        >
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          {backLabel}
        </button>
        <h1 className="nl-headline text-[var(--nl-ink)]">Configurações</h1>
        <div className="w-16" />
      </header>

      {/* Admin & Google */}
      {isAdmin ? (
        <section className="nl-card p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="nl-title text-[var(--nl-ink)]">Admin &amp; Conexão Google</h2>
              <p className="nl-body-sm text-[var(--nl-muted)] break-words">
                {gmailEmail || userEmail}
              </p>
              {lastSyncAt ? (
                <p className="nl-label text-[var(--nl-muted)] mt-0.5">
                  Última atualização: {relativeWhen(lastSyncAt)}
                </p>
              ) : null}
            </div>
            {gmailConnected ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#1f9d5a] text-[#232323] nl-label whitespace-nowrap">
                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                Conectado
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full bg-[#e2701a] text-[#292929] nl-label whitespace-nowrap">
                Pendente
              </span>
            )}
          </div>

          <a
            href="/api/auth/google"
            className="w-full min-h-[48px] rounded-full bg-white text-[var(--nl-ink)] font-bold text-sm flex items-center justify-center gap-2.5 shadow-md nl-press"
          >
            <GoogleLogoIcon className="w-5 h-5" />
            {gmailConnected ? "Reconectar Google" : "Conectar Gmail"}
          </a>

          {gmailConnected ? (
            <div className="grid grid-cols-2 gap-2">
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
                className="nl-btn-soft min-h-[44px] disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
                Sincronizar histórico
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmAction({ kind: "disconnect" })}
                className="min-h-[44px] rounded-full bg-[#d93636]/15 border border-[#d93636]/35 text-[var(--nl-danger-text)] nl-label nl-press disabled:opacity-60"
              >
                Desconectar
              </button>
            </div>
          ) : null}
        </section>
      ) : (
        <GlassHero>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="nl-headline text-[var(--nl-ink)]">Conta da Equipe</h2>
              <p className="nl-body-sm text-[var(--nl-muted)] break-words">{userEmail}</p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-[var(--nl-fill)]/20 border border-[var(--nl-primary)]/40 text-[var(--nl-bright)] nl-label">
              Equipe
            </span>
          </div>
          <p className="nl-body-sm text-[var(--nl-muted)]">
            Sua conta vê a agenda, a semana e os alertas. O financeiro completo e a
            conexão Google ficam com o administrador.
          </p>
        </GlassHero>
      )}

      {/* Grouped rows */}
      <section className="nl-card nl-divide overflow-hidden">
        <div className="nl-row flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="nl-title">Tema do aplicativo</h3>
            <p className="nl-body-sm text-[var(--nl-muted)]">
              {theme === "light" ? "Modo claro" : "Modo escuro"}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={theme === "light"}
            aria-label="Alternar modo claro"
            onClick={() => applyTheme(theme === "light" ? "dark" : "light")}
            className={`relative w-[64px] h-10 flex-none rounded-full border nl-press transition-colors duration-200 ${
              theme === "light"
                ? "bg-[#0ec0e0]/35 border-[#0ec0e0]/55"
                : "bg-[#031e29]/70 border-[#1d6480]/60"
            }`}
          >
            <span
              className={`absolute top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center transition-[transform,background-color,color] duration-200 ${
                theme === "light"
                  ? "translate-x-[28px] bg-[#0ec0e0] text-[#031e29]"
                  : "translate-x-1 bg-[#113f52] text-[#8dddf0]"
              }`}
            >
              {theme === "light" ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </span>
          </button>
        </div>

        <div className="nl-row flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="nl-title">Texto grande</h3>
            <p className="nl-body-sm text-[var(--nl-muted)]">
              Letras maiores, mais fáceis de ler
            </p>
          </div>
          <div className="grid grid-cols-2 nl-seg flex-none" role="group" aria-label="Tamanho do texto">
            <button
              type="button"
              aria-pressed={!textLarge}
              onClick={() => applyTextSize(false)}
              className="nl-seg-btn min-w-[52px]"
            >
              Normal
            </button>
            <button
              type="button"
              aria-pressed={textLarge}
              onClick={() => applyTextSize(true)}
              className="nl-seg-btn min-w-[52px]"
            >
              Grande
            </button>
          </div>
        </div>

        {isAdmin ? (
          <button
            type="button"
            onClick={onOpenTeams}
            className="w-full nl-row flex items-center justify-between gap-3 text-left nl-press"
          >
            <span className="min-w-0">
              <span className="nl-title block">Equipes &amp; Escalas</span>
              <span className="nl-body-sm text-[var(--nl-muted)]">
                Defina a equipe de cada cleaner
              </span>
            </span>
            <ChevronRight className="w-5 h-5 text-[var(--nl-soft)] flex-none" aria-hidden="true" />
          </button>
        ) : null}

        <div className="nl-row flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="nl-title">Notificações em Tempo Real</h3>
            <p className="nl-body-sm text-[var(--nl-muted)]">
              Push para cancelamentos e atrasos
            </p>
          </div>
          <span
            className={`px-2.5 py-0.5 rounded-full nl-label whitespace-nowrap ${
              pushCaps.permission === "granted"
                ? "bg-[#1f9d5a] text-[#232323]"
                : pushCaps.permission === "denied"
                  ? "bg-[#d93636] text-white"
                  : "bg-[var(--nl-fill)]/20 border border-[var(--nl-primary)]/40 text-[var(--nl-bright)]"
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

        {isAdmin ? (
          <button
            type="button"
            onClick={() => setView("users")}
            className="w-full nl-row flex items-center justify-between gap-3 text-left nl-press"
          >
            <span className="min-w-0">
              <span className="nl-title block">Usuários com Acesso</span>
              <span className="nl-body-sm text-[var(--nl-muted)]">
                {userEmail} (Admin)
              </span>
            </span>
            <ChevronRight className="w-5 h-5 text-[var(--nl-soft)] flex-none" aria-hidden="true" />
          </button>
        ) : null}
      </section>

      {/* Face ID / fingerprint */}
      {isAdmin ? (
        <section className="nl-card p-4 flex flex-col gap-2.5" aria-label="Face ID">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Fingerprint className="w-4 h-4 text-[var(--nl-bright)] flex-none" aria-hidden="true" />
              <h3 className="nl-title">Face ID / impressão digital</h3>
            </div>
            <span className="nl-label text-[var(--nl-muted)] whitespace-nowrap">
              {passkeyCount === null
                ? "…"
                : passkeyCount > 0
                  ? `${passkeyCount} ativa(s)`
                  : "Não ativado"}
            </span>
          </div>
          <p className="nl-body-sm text-[var(--nl-muted)]">
            {isPasskeySupported()
              ? "Entre com um toque no Face ID depois de ativar neste aparelho. Se não ativar pelo ícone instalado, abra o North Live no Safari e ative por lá."
              : "A biometria não está disponível neste navegador/app. Abra o North Live no Safari do iPhone (ou atualize o iOS) e tente de novo."}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={bioBusy || !isPasskeySupported()}
              onClick={async () => {
                setBioBusy(true);
                setFeedback(null);
                try {
                  await registerPasskey();
                  const res = await fetch("/api/auth/webauthn/credentials", { cache: "no-store" });
                  const j = res.ok ? await res.json() : null;
                  if (j?.credentials) setPasskeyCount(j.credentials.length);
                  setFeedbackIsError(false);
                  setFeedback("Face ID ativado neste aparelho.");
                } catch (err) {
                  setFeedbackIsError(true);
                  setFeedback(err instanceof Error ? err.message : "Não foi possível ativar.");
                } finally {
                  setBioBusy(false);
                }
              }}
              className="nl-btn-primary min-h-[44px] text-[11px] disabled:opacity-60"
            >
              {bioBusy ? "Aguardando…" : "Ativar Face ID"}
            </button>
            <button
              type="button"
              disabled={bioBusy || !passkeyCount || !isPasskeySupported()}
              onClick={async () => {
                setBioBusy(true);
                try {
                  await fetch("/api/auth/webauthn/credentials", { method: "DELETE" });
                  setPasskeyCount(0);
                  setFeedbackIsError(false);
                  setFeedback("Chaves biométricas removidas.");
                } finally {
                  setBioBusy(false);
                }
              }}
              className="min-h-[44px] rounded-full bg-[#d93636]/15 border border-[#d93636]/35 text-[var(--nl-danger-text)] nl-label nl-press disabled:opacity-60"
            >
              Remover chaves
            </button>
          </div>
        </section>
      ) : null}

      {/* Push controls */}
      <section className="nl-card p-4 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BellRing className="w-4 h-4 text-[var(--nl-bright)]" aria-hidden="true" />
            <h3 className="nl-title">Push neste aparelho</h3>
          </div>
        </div>
        <p className="nl-body-sm text-[var(--nl-muted)]">
          {pushCaps.isIos && !pushCaps.isStandalone
            ? "No iPhone, adicione o app à Tela de Início para habilitar notificações push com a tela bloqueada."
            : "Receba push na hora para cancelamentos, atrasos, pagamentos e novos alertas."}
        </p>
        {pushCaps.supported ? (
          pushCaps.permission !== "granted" ? (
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
              className="nl-btn-primary w-full disabled:opacity-60"
            >
              Permitir Notificações
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-2">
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
                className="nl-btn-soft min-h-[44px] disabled:opacity-60"
              >
                Testar notificação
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
                      r.ok ? "Push reativado neste aparelho." : r.error || "Não foi possível reativar.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
                className="nl-btn-soft min-h-[44px] disabled:opacity-60"
              >
                Reativar push
              </button>
            </div>
          )
        ) : null}
      </section>

      {/* Fixed recurring bookings */}
      {isAdmin ? (
        <section className="nl-card p-4 flex flex-col gap-2.5">
          <div>
            <h3 className="nl-title">Recorrentes Fixas (Semana)</h3>
            <p className="nl-body-sm text-[var(--nl-muted)]">
              Mostra clientes fixos nos próximos dias até chegar o lembrete da véspera.
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            {recurring.map((rule) => (
              <div
                key={rule.id}
                className="flex items-center justify-between gap-2 rounded-[14px] bg-[var(--nl-bg)]/45 border border-[var(--nl-border)] px-3 py-2"
              >
                <div className="min-w-0">
                  <b className="nl-body-sm block break-words">{rule.cu}</b>
                  <span className="nl-label text-[var(--nl-muted)]">
                    {WEEKDAY_NAMES[rule.wd]} · {formatTime(rule.st)}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Remover ${rule.cu}`}
                  onClick={() => setConfirmAction({ kind: "recurring", rule })}
                  className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--nl-danger-text)] hover:bg-[#d93636]/10"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-2 pt-1">
            <input
              type="text"
              placeholder="Cliente recorrente (ex.: Guadalupe Zamudio)"
              value={newCustomer}
              onChange={(e) => setNewCustomer(e.target.value)}
              className="nl-input"
            />
            <div className="grid grid-cols-[minmax(0,1fr)_104px] gap-2">
              <select
                value={newWd}
                onChange={(e) => setNewWd(Number(e.target.value))}
                className="nl-input px-2.5 w-full"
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
                className="nl-input px-2.5 w-full"
              />
              <button
                type="button"
                disabled={busy || !newCustomer.trim()}
                onClick={() => void handleAddRecurring()}
                className="col-span-2 w-full min-h-[44px] rounded-full bg-[var(--nl-fill)]/15 border border-[var(--nl-primary)]/40 text-[var(--nl-soft)] nl-label inline-flex items-center justify-center gap-1 disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                Adicionar recorrente
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* Install hint */}
      {!pwaHintDismissed ? (
        <section className="relative nl-card p-4 pr-12 flex items-start gap-3">
          <button
            type="button"
            onClick={dismissPwaHint}
            aria-label="Descartar aviso de instalação"
            className="absolute top-0 right-0 w-11 h-11 rounded-full flex items-center justify-center text-[var(--nl-muted)] nl-press"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <Smartphone className="w-5 h-5 text-[var(--nl-bright)] flex-none mt-0.5" aria-hidden="true" />
          <div className="nl-body-sm text-[var(--nl-muted)]">
            <b className="text-[var(--nl-ink)] block mb-0.5">Instalar no iPhone como App</b>
            No Safari, toque em <b>Compartilhar</b> e escolha{" "}
            <b>Adicionar à Tela de Início</b> para abrir o North Live em tela cheia com o
            ícone oficial da North Cleaning ATL.
          </div>
        </section>
      ) : null}

      {/* Saude do app + backup + atividade */}
      {isAdmin ? (
        <section className="nl-card p-4 flex flex-col gap-3" aria-label="Saúde do aplicativo">
          <h3 className="nl-title">Saúde do aplicativo</h3>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="nl-kpi-tile">
              <span className="nl-label text-[var(--nl-muted)]">Versão</span>
              <b className="block nl-title tabular-nums mt-0.5">{appVersion}</b>
            </div>
            <div className="nl-kpi-tile">
              <span className="nl-label text-[var(--nl-muted)]">Armazenamento</span>
              <b className="block nl-title mt-0.5">{storageMode === "supabase" ? "Nuvem" : "Local"}</b>
            </div>
            <div className="nl-kpi-tile">
              <span className="nl-label text-[var(--nl-muted)]">Abertura</span>
              <b className="block nl-title tabular-nums mt-0.5">
                {perfEntries.find((p) => p.key === "primeiros-dados")
                  ? `${perfEntries.find((p) => p.key === "primeiros-dados")?.ms} ms`
                  : "—"}
              </b>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="nl-body-sm text-[var(--nl-muted)]">
              Última sincronização:{" "}
              <b className="text-[var(--nl-ink)]">
                {lastSyncAt ? relativeWhen(lastSyncAt) : "ainda não"}
              </b>
            </span>
            <span className="nl-body-sm text-[var(--nl-muted)]">
              Erros recentes: <b className="text-[var(--nl-ink)]">{clientErrors.length}</b>
            </span>
          </div>

          {clientErrors.length ? (
            <div className="flex flex-col gap-1.5">
              {clientErrors.slice(0, 4).map((err, i) => (
                <p
                  key={`${err.at}-${i}`}
                  className="nl-body-sm rounded-xl bg-[#d93636]/10 border border-[#d93636]/25 text-[var(--nl-danger-text)] px-3 py-2 break-words"
                >
                  {err.message}
                </p>
              ))}
              <button
                type="button"
                onClick={() => {
                  clearClientErrors();
                  setClientErrors([]);
                }}
                className="nl-btn-soft min-h-[36px] self-start"
              >
                Limpar erros
              </button>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => downloadExport("json")}
              className="nl-btn-soft min-h-[44px]"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              Backup (JSON)
            </button>
            <button
              type="button"
              onClick={() => downloadExport("csv")}
              className="nl-btn-soft min-h-[44px]"
            >
              <FileCsv className="w-4 h-4" aria-hidden="true" />
              Leads (CSV)
            </button>
          </div>
        </section>
      ) : null}

      {activity.length ? (
        <section className="nl-card p-4 flex flex-col gap-2.5" aria-label="Atividade recente">
          <h3 className="nl-title">Atividade recente</h3>
          <ul className="flex flex-col gap-2">
            {[...activity]
              .sort((a, b) => b.at - a.at)
              .slice(0, 10)
              .map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="nl-body-sm font-semibold text-[var(--nl-ink)] break-words">
                      {item.action.replace(/_/g, " ")}
                    </span>
                    <span className="nl-body-sm block text-[var(--nl-muted)] break-words">
                      {item.detail}
                    </span>
                    <span className="nl-label text-[var(--nl-muted)]">{item.actor}</span>
                  </span>
                  <time className="nl-mono text-[var(--nl-muted)] tabular-nums whitespace-nowrap">
                    {relativeWhen(item.at)}
                  </time>
                </li>
              ))}
          </ul>
        </section>
      ) : null}

      {feedback ? (
        <p
          className={`nl-body-sm text-center font-semibold ${
            feedbackIsError ? "text-[var(--nl-danger-text)]" : "text-[var(--nl-success-text)]"
          }`}
        >
          {feedback}
        </p>
      ) : null}

      <button
        type="button"
        onClick={() => void onLogout()}
        className="w-full min-h-[48px] rounded-full bg-[#d93636] text-white nl-label-lg shadow-md inline-flex items-center justify-center gap-2 nl-press"
      >
        <LogOut className="w-4 h-4" aria-hidden="true" />
        Sair da conta
      </button>

      {confirmAction ? (
        <div
          className="nl-dialog-backdrop fixed inset-0 z-50 flex items-center justify-center p-5"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmAction(null);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="settings-confirm-title"
            className="nl-glass-dialog nl-dialog-in w-full max-w-[340px] p-5 flex flex-col gap-4"
          >
            <div>
              <h2 id="settings-confirm-title" className="nl-headline text-[var(--nl-ink)]">
                {confirmAction.kind === "disconnect"
                  ? "Desconectar o Gmail?"
                  : `Remover ${confirmAction.rule.cu}?`}
              </h2>
              <p className="nl-body-sm text-[var(--nl-muted)] mt-1">
                {confirmAction.kind === "disconnect"
                  ? "Os dados já sincronizados continuam no app, mas novas limpezas não vão chegar até reconectar."
                  : "A recorrente fixa sai da agenda. Você pode adicionar de novo quando quiser."}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="nl-btn-soft min-h-[44px]"
              >
                Cancelar
              </button>
              <button
                type="button"
                autoFocus
                disabled={busy}
                onClick={async () => {
                  const action = confirmAction;
                  setConfirmAction(null);
                  setBusy(true);
                  try {
                    if (action.kind === "disconnect") {
                      await onDisconnectGmail();
                      setFeedbackIsError(false);
                      setFeedback("Gmail desconectado.");
                    } else {
                      await onSaveRecurring(
                        recurring.filter((r) => r.id !== action.rule.id),
                      );
                      setFeedbackIsError(false);
                      setFeedback("Recorrente removida.");
                    }
                  } finally {
                    setBusy(false);
                  }
                }}
                className="min-h-[44px] rounded-full bg-[#d93636] text-white nl-label nl-press disabled:opacity-60"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
