"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CalendarDays,
  DollarSign,
  RefreshCw,
  Settings,
  Star,
  Users,
} from "lucide-react";
import {
  ALERT_KIND_META,
  CRITICAL_ALERT_KINDS,
  isBookingVisible,
} from "@/lib/north-live/schedule-engine";
import {
  addDays,
  etParts,
  formatTime,
  shortDate,
  weekdayShort,
} from "@/lib/north-live/time";
import type {
  AlertItem,
  ManualPaymentEntry,
  RecurringRule,
  ScheduledBooking,
  StatusEvent,
  UserSession,
} from "@/lib/north-live/types";
import { AdminGoogleModal } from "./AdminGoogleModal";
import { AgendaView } from "./AgendaView";
import { AlertsAndPaymentsView } from "./AlertsAndPaymentsView";
import { BrandSparkleIcon, GoogleLogoIcon } from "./BrandLogo";
import { LoginScreen } from "./LoginScreen";
import { ReviewsView } from "./ReviewsView";
import { TeamsModal } from "./TeamsModal";

type TabId = "agenda" | "alertas" | "pag" | "rev";

interface LivePayload {
  user: { email: string; role: "admin" | "team" };
  gmailConnected: boolean;
  gmailEmail: string | null;
  lastSyncAt: number | null;
  lastFullSyncAt: number | null;
  lastSyncStatus: "idle" | "syncing" | "ok" | "error";
  lastSyncError: string | null;
  oauthConfigured: boolean;
  oauthRedirectUri: string;
  storageMode: "supabase" | "local";
  O: Record<string, ScheduledBooking>;
  EV: StatusEvent[];
  AL: AlertItem[];
  teams: Record<string, string>;
  recurring: RecurringRule[];
  paidManual: Record<string, ManualPaymentEntry>;
  hiddenBookings: Record<string, 1 | -1>;
}

interface NorthLiveAppProps {
  initialSession: Pick<UserSession, "email" | "role"> | null;
}

export function NorthLiveApp({ initialSession }: NorthLiveAppProps) {
  const [session, setSession] = useState(initialSession);
  const [data, setData] = useState<LivePayload | null>(null);
  const [loading, setLoading] = useState(Boolean(initialSession));
  const [syncing, setSyncing] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerInfo, setBannerInfo] = useState<string | null>(null);

  const [tab, setTab] = useState<TabId>("agenda");
  const [selectedDay, setSelectedDay] = useState<string>(() => etParts(Date.now()).key);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [teamsOpen, setTeamsOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);

  const lastPollRef = useRef<number>(0);
  const bootedForRef = useRef<string | null>(null);
  const sessionEmail = session?.email ?? null;
  const sessionRole = session?.role ?? null;

  const fetchLive = useCallback(async (poll = true) => {
    try {
      const res = await fetch(`/api/live${poll ? "?poll=1" : ""}`, {
        cache: "no-store",
      });
      if (res.status === 401) {
        bootedForRef.current = null;
        setSession(null);
        setData(null);
        return;
      }
      if (!res.ok) return;
      const json = (await res.json()) as LivePayload;
      setData(json);
      setSession((prev) =>
        prev && prev.email === json.user.email && prev.role === json.user.role
          ? prev
          : json.user,
      );
      lastPollRef.current = Date.now();
    } catch {
      /* retain last state on transient network error */
    } finally {
      setLoading(false);
    }
  }, []);

  const triggerSync = useCallback(
    async (full = false) => {
      setSyncing(true);
      setBannerError(null);
      try {
        const res = await fetch("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ full }),
        });
        const json = (await res.json()) as { error?: string };
        if (!res.ok) {
          setBannerError(json.error || "Falha ao sincronizar Gmail.");
          return;
        }
        await fetchLive(false);
      } catch {
        setBannerError("Erro de rede ao sincronizar Gmail.");
      } finally {
        setSyncing(false);
      }
    },
    [fetchLive],
  );

  // Boot + handle OAuth callback query params (`?gmail=connected` / `?gmail_error=...`)
  useEffect(() => {
    if (!sessionEmail) {
      bootedForRef.current = null;
      return;
    }
    if (bootedForRef.current === sessionEmail) return;
    bootedForRef.current = sessionEmail;

    const params = new URLSearchParams(window.location.search);
    const gmailParam = params.get("gmail");
    const gmailError = params.get("gmail_error");

    if (gmailParam || gmailError) {
      window.history.replaceState({}, "", window.location.pathname);
    }

    if (gmailError) {
      setBannerError(`Erro na conexão Google: ${gmailError}`);
    }

    if (Date.now() - lastPollRef.current < 5000 && gmailParam !== "connected") {
      return;
    }

    void fetchLive(false).then(async () => {
      if (gmailParam === "connected") {
        setBannerInfo("Gmail conectado! Subindo histórico completo dos últimos 60 dias…");
        await triggerSync(true);
        setBannerInfo(null);
      }
    });
  }, [sessionEmail, fetchLive, triggerSync]);

  // Live clock tick every 15s (keeps active timers & lateness accurate) + 55s Gmail auto-poll
  useEffect(() => {
    if (!sessionEmail) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (data?.gmailConnected && !syncing && now - lastPollRef.current > 55_000) {
        void fetchLive(true);
      }
    }, 15_000);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        const now = Date.now();
        setNowMs(now);
        if (data?.gmailConnected && now - lastPollRef.current > 30_000) {
          void fetchLive(true);
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [sessionEmail, sessionRole, data?.gmailConnected, syncing, fetchLive]);

  const todayParts = etParts(nowMs);
  const daysStrip = useMemo(() => {
    const base = etParts(nowMs);
    return Array.from({ length: 8 }, (_, i) => addDays(base, i));
  }, [nowMs]);

  useEffect(() => {
    if (!daysStrip.some((d) => d.key === selectedDay)) {
      setSelectedDay(todayParts.key);
    }
  }, [daysStrip, selectedDay, todayParts.key]);

  const { alertBadgeCount, payBadgeCount } = useMemo(() => {
    if (!data) return { alertBadgeCount: 0, payBadgeCount: 0 };
    let aCount = 0;
    let pCount = 0;
    for (const item of data.AL) {
      if (etParts(item.t).key !== todayParts.key) continue;
      if (!CRITICAL_ALERT_KINDS.has(item.k)) continue;
      const meta = ALERT_KIND_META[item.k];
      if (meta?.tab === "a") aCount++;
      if (meta?.tab === "p") pCount++;
    }
    return { alertBadgeCount: aCount, payBadgeCount: pCount };
  }, [data, todayParts.key]);

  async function handleSaveManualPay(key: string, entry: ManualPaymentEntry | null) {
    const res = await fetch("/api/ops/pay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, entry }),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        paidManual: Record<string, ManualPaymentEntry>;
      };
      setData((prev) => (prev ? { ...prev, paidManual: json.paidManual } : prev));
    }
  }

  async function handleToggleHide(key: string, hide: boolean) {
    const res = await fetch("/api/ops/hide", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, hide }),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        hiddenBookings: Record<string, 1 | -1>;
      };
      setData((prev) =>
        prev ? { ...prev, hiddenBookings: json.hiddenBookings } : prev,
      );
    }
  }

  async function handleSaveTeams(map: Record<string, string>) {
    const res = await fetch("/api/config/teams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ map }),
    });
    if (!res.ok) throw new Error("Erro ao salvar equipes");
    const json = (await res.json()) as { teams: Record<string, string> };
    setData((prev) => (prev ? { ...prev, teams: json.teams } : prev));
  }

  async function handleSaveRecurring(items: RecurringRule[]) {
    const res = await fetch("/api/config/recurring", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    });
    if (!res.ok) throw new Error("Erro ao salvar recorrentes");
    await fetchLive(false);
  }

  async function handleSaveRefreshToken(refreshToken: string) {
    const res = await fetch("/api/auth/google/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) throw new Error(json.error || "Token inválido");
    await fetchLive(false);
  }

  async function handleDisconnectGmail() {
    await fetch("/api/auth/google/disconnect", { method: "POST" });
    await fetchLive(false);
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setAdminOpen(false);
    setSession(null);
    setData(null);
  }

  if (!session) {
    return (
      <LoginScreen
        onSuccess={() => {
          setLoading(true);
          void fetchLive(true);
        }}
      />
    );
  }

  const allBookings = data ? Object.values(data.O) : [];
  const gmailConnected = Boolean(data?.gmailConnected);
  const liveLabel = syncing
    ? "Sincronizando Gmail…"
    : gmailConnected
      ? data?.lastSyncAt
        ? `Ao vivo · ${formatTime(etParts(data.lastSyncAt).min)}`
        : "Gmail conectado"
      : "Gmail pendente";

  return (
    <div className="min-h-[100dvh] bg-[var(--nl-bg)] text-[var(--nl-ink)] flex flex-col">
      {/* Centered mobile shell */}
      <div className="w-full max-w-[520px] mx-auto flex-1 flex flex-col bg-[var(--nl-bg)] sm:shadow-2xl sm:border-x sm:border-[var(--nl-border)]">
        {/* Sticky Deep Navy Brand Header */}
        <header className="sticky top-0 z-30 bg-[#0A2E3C] text-white pt-[max(12px,env(safe-area-inset-top))] pb-3 shadow-md">
          <div className="px-4">
            {/* Top row */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <BrandSparkleIcon className="w-9 h-9 rounded-xl shadow-xs flex-none" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h1 className="text-[19px] font-extrabold tracking-tight leading-none">
                      North Live
                    </h1>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span
                      className={`w-2 h-2 rounded-full flex-none ${
                        syncing
                          ? "bg-[#F3C35B]"
                          : data?.lastSyncStatus === "error"
                            ? "bg-[#FF8B8B]"
                            : gmailConnected
                              ? "bg-[#0EC0E0] nl-live-dot"
                              : "bg-[#F3C35B]"
                      }`}
                    />
                    <span className="text-[11.5px] font-medium text-[#D7E5EA] truncate tabular-nums">
                      {liveLabel}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-none">
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void triggerSync(false)}
                  aria-label="Atualizar e-mails do Gmail"
                  className="min-h-[42px] px-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold inline-flex items-center gap-1.5 active:scale-[0.97] transition disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-[#0EC0E0] ${syncing ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  <span className="hidden xs:inline">Atualizar</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTeamsOpen(true)}
                  aria-label="Configurar equipes"
                  className="min-h-[42px] px-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold inline-flex items-center gap-1.5 active:scale-[0.97] transition"
                >
                  <Users className="w-3.5 h-3.5 text-[#46D3EC]" aria-hidden="true" />
                  <span>Equipes</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAdminOpen(true)}
                  aria-label="Conta e conexão Google"
                  className="w-[42px] min-h-[42px] rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center active:scale-[0.97] transition relative"
                >
                  <Settings className="w-4 h-4 text-[#D7E5EA]" aria-hidden="true" />
                  {!gmailConnected && session.role === "admin" ? (
                    <span className="w-2.5 h-2.5 rounded-full bg-[#E2701A] border-2 border-[#0A2E3C] absolute -top-0.5 -right-0.5" />
                  ) : null}
                </button>
              </div>
            </div>

            {/* 8-Day Horizontal Strip (Hoje + 7 dias) */}
            <div
              className="flex gap-2 overflow-x-auto no-scrollbar mt-3 pb-0.5"
              aria-label="Dias da semana"
            >
              {daysStrip.map((day, idx) => {
                const active = selectedDay === day.key;
                const count = allBookings.filter(
                  (o) =>
                    o.day === day.key &&
                    isBookingVisible(o, data?.hiddenBookings || {}, nowMs),
                ).length;

                return (
                  <button
                    key={day.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setSelectedDay(day.key);
                      if (tab !== "agenda") setTab("agenda");
                    }}
                    className={`flex-none min-w-[78px] rounded-2xl px-3 py-2 text-left border transition active:scale-[0.97] ${
                      active
                        ? "bg-white text-[#0A2E3C] border-white shadow-sm"
                        : "bg-white/10 text-white border-white/15 hover:bg-white/15"
                    }`}
                  >
                    <span
                      className={`block text-[11px] font-medium ${
                        active ? "text-[#086A80]" : "text-[#B3C8D1]"
                      }`}
                    >
                      {idx === 0 ? "hoje" : weekdayShort(day)} {shortDate(day.key)}
                    </span>
                    <b className="block text-[19px] font-extrabold leading-tight tabular-nums mt-0.5">
                      {count}
                      {idx >= 2 ? "+" : ""}
                    </b>
                    <span
                      className={`block text-[10.5px] ${
                        active ? "text-[#52666e]" : "text-[#B3C8D1]"
                      }`}
                    >
                      {idx >= 2 ? "por e-mail" : "limpezas"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        {/* Main Scrollable Body */}
        <main className="flex-1 px-4 pt-4 pb-28 space-y-4">
          {/* Status / Error Banners */}
          {bannerInfo ? (
            <div className="rounded-2xl bg-[#0A2E3C] text-white px-4 py-3 text-xs font-semibold flex items-center gap-2.5 shadow-sm border border-[#0EC0E0]/40">
              <RefreshCw className="w-4 h-4 text-[#0EC0E0] animate-spin flex-none" />
              <span>{bannerInfo}</span>
            </div>
          ) : null}

          {bannerError || data?.lastSyncError ? (
            <div className="rounded-2xl bg-[#D93636]/10 border border-[#D93636]/30 text-[#B3261E] dark:text-[#FFB4AB] px-3.5 py-2.5 text-xs font-medium flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 flex-none" aria-hidden="true" />
                <span className="truncate">{bannerError || data?.lastSyncError}</span>
              </div>
              {session.role === "admin" ? (
                <button
                  type="button"
                  onClick={() => setAdminOpen(true)}
                  className="flex-none font-bold underline"
                >
                  Configurar
                </button>
              ) : null}
            </div>
          ) : null}

          {/* Prominent Google Connect CTA when Admin logged in and Gmail is not connected yet */}
          {!loading && session.role === "admin" && !gmailConnected ? (
            <div className="rounded-3xl bg-gradient-to-br from-[#0A2E3C] to-[#12495E] text-white p-5 shadow-lg border border-[#0EC0E0]/30 space-y-3">
              <div className="flex items-start gap-3">
                <BrandSparkleIcon className="w-10 h-10 rounded-xl flex-none" />
                <div>
                  <h2 className="text-base font-bold leading-snug">
                    Conecte o Gmail para subir os dados ao vivo
                  </h2>
                  <p className="text-xs text-[#D7E5EA] mt-1 leading-relaxed">
                    Autorize a conta <b>contact@northcleaningatl.com</b> com o Google uma única vez. Assim que conectar, todas as limpezas, alertas, Square, Venmo e reviews sobem automaticamente.
                  </p>
                </div>
              </div>

              <a
                href="/api/auth/google"
                className="w-full min-h-[48px] rounded-2xl bg-white hover:bg-[#F4FAFD] text-[#12222A] font-bold text-sm flex items-center justify-center gap-2.5 shadow-md active:scale-[0.98] transition"
              >
                <GoogleLogoIcon className="w-5 h-5" />
                Logar com Google e Sincronizar
              </a>
            </div>
          ) : null}

          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-24 rounded-2xl bg-[var(--nl-surface)] border border-[var(--nl-border)] animate-pulse"
                />
              ))}
            </div>
          ) : data ? (
            <>
              {tab === "agenda" ? (
                <AgendaView
                  selectedDay={selectedDay}
                  bookingsByKey={data.O}
                  events={data.EV}
                  alerts={data.AL}
                  teams={data.teams}
                  paidManual={data.paidManual}
                  hiddenBookings={data.hiddenBookings}
                  gmailConnected={gmailConnected}
                  nowMs={nowMs}
                  onSaveManualPay={handleSaveManualPay}
                  onToggleHide={handleToggleHide}
                />
              ) : null}

              {tab === "alertas" ? (
                <AlertsAndPaymentsView
                  mode="alertas"
                  alerts={data.AL}
                  bookingsByKey={data.O}
                  hiddenBookings={data.hiddenBookings}
                  paidManual={data.paidManual}
                  nowMs={nowMs}
                />
              ) : null}

              {tab === "pag" ? (
                <AlertsAndPaymentsView
                  mode="pag"
                  alerts={data.AL}
                  bookingsByKey={data.O}
                  hiddenBookings={data.hiddenBookings}
                  paidManual={data.paidManual}
                  nowMs={nowMs}
                />
              ) : null}

              {tab === "rev" ? (
                <ReviewsView alerts={data.AL} nowMs={nowMs} />
              ) : null}
            </>
          ) : null}
        </main>

        {/* iOS Frosted Bottom Tab Bar */}
        <nav
          aria-label="Seções"
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[520px] z-40 bg-[var(--nl-surface)]/90 backdrop-blur-xl border-t border-[var(--nl-border)] pb-[env(safe-area-inset-bottom,0px)]"
        >
          <div className="grid grid-cols-4">
            {(
              [
                { id: "agenda", label: "Agenda", Icon: CalendarDays, badge: 0 },
                { id: "alertas", label: "Alertas", Icon: Bell, badge: alertBadgeCount },
                { id: "pag", label: "Pagamentos", Icon: DollarSign, badge: payBadgeCount },
                { id: "rev", label: "Reviews", Icon: Star, badge: 0 },
              ] as const
            ).map(({ id, label, Icon, badge }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => {
                    setTab(id);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className={`relative min-h-[58px] py-2 px-1 flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition ${
                    active
                      ? "text-[#0A7A92] dark:text-[#0EC0E0]"
                      : "text-[var(--nl-muted)]"
                  }`}
                >
                  {active ? (
                    <span className="absolute top-0 left-1/4 right-1/4 h-[3px] rounded-b-full bg-[#0EC0E0]" />
                  ) : null}
                  <div className="relative">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                    {badge > 0 ? (
                      <span className="absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#D93636] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                        {badge}
                      </span>
                    ) : null}
                  </div>
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Modals */}
      {data ? (
        <>
          <TeamsModal
            open={teamsOpen}
            onClose={() => setTeamsOpen(false)}
            bookingsByKey={data.O}
            events={data.EV}
            teams={data.teams}
            onSaveTeams={handleSaveTeams}
          />
          <AdminGoogleModal
            open={adminOpen}
            onClose={() => setAdminOpen(false)}
            userEmail={session.email}
            role={session.role}
            gmailConnected={gmailConnected}
            gmailEmail={data.gmailEmail}
            lastSyncAt={data.lastSyncAt}
            oauthConfigured={data.oauthConfigured}
            oauthRedirectUri={data.oauthRedirectUri}
            storageMode={data.storageMode}
            recurring={data.recurring}
            onTriggerFullSync={() => triggerSync(true)}
            onSaveRefreshToken={handleSaveRefreshToken}
            onDisconnectGmail={handleDisconnectGmail}
            onSaveRecurring={handleSaveRecurring}
            onLogout={handleLogout}
          />
        </>
      ) : null}
    </div>
  );
}
