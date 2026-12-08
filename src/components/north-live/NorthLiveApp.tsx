"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import {
  AlertTriangle,
  ArrowDown,
  Award,
  Bell,
  CalendarDays,
  CalendarRange,
  DollarSign,
  RefreshCw,
  Settings,
  X,
} from "lucide-react";
import {
  closeAlertNotifications,
  detectPushCapabilities,
  enablePushNotifications,
  ensureServiceWorkerRegistration,
  showForegroundBrowserNotification,
  syncAppBadge,
  syncExistingPushSubscription,
  type PushClientCapabilities,
} from "@/lib/client/push-client";
import { playNavClickSound, primeNavAudio } from "@/lib/client/ui-sound";
import { notificationCopyForAlert } from "@/lib/north-live/notification-copy";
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
  BookingConfirmation,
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
import { FinancialHubView } from "./FinancialHubView";
import { LoginScreen } from "./LoginScreen";
import { NotificationPromptBanner } from "./NotificationPromptBanner";
import { QualityHubView } from "./QualityHubView";
import { SplashLaunchScreen } from "./SplashLaunchScreen";
import { TabErrorBoundary } from "./TabErrorBoundary";
import { TeamsModal } from "./TeamsModal";
import { WeekOverviewView } from "./WeekOverviewView";

type TabId = "agenda" | "semana" | "alertas" | "pag" | "rev";

interface LiveToastItem {
  id: string;
  title: string;
  body: string;
  color: string;
  targetTab: TabId;
}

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
  commissionPct?: number;
  teams: Record<string, string>;
  recurring: RecurringRule[];
  paidManual: Record<string, ManualPaymentEntry>;
  hiddenBookings: Record<string, 1 | -1>;
  confirmations: Record<string, BookingConfirmation>;
}

interface NorthLiveAppProps {
  initialSession: Pick<UserSession, "email" | "role"> | null;
}

const DISMISSED_ALERTS_KEY = "nl_dismissed_alerts";

function readDismissedAlerts(): Record<string, 1> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(DISMISSED_ALERTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      const map: Record<string, 1> = {};
      for (const id of parsed) {
        if (typeof id === "string" && id) map[id] = 1;
      }
      return map;
    }
    if (parsed && typeof parsed === "object") {
      return parsed as Record<string, 1>;
    }
  } catch {
    /* ignore */
  }
  return {};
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
  const [splashActive, setSplashActive] = useState(false);
  const [pushBannerDismissed, setPushBannerDismissed] = useState(false);
  const [dismissedAlerts, setDismissedAlerts] = useState<Record<string, 1>>({});
  const [liveToasts, setLiveToasts] = useState<LiveToastItem[]>([]);
  const [pullDistance, setPullDistance] = useState(0);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const [pushCaps, setPushCaps] = useState<PushClientCapabilities>({
    supported: false,
    isIos: false,
    isStandalone: false,
    permission: "unsupported",
  });

  const lastPollRef = useRef<number>(0);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const pullStartRef = useRef<{ y: number } | null>(null);
  const pullDistanceRef = useRef(0);
  const pullRefreshingRef = useRef(false);
  const bootedForRef = useRef<string | null>(null);
  const seenAlertIdsRef = useRef<Set<string>>(new Set());
  const hasSeededAlertsRef = useRef(false);
  const sessionEmail = session?.email ?? null;
  const sessionRole = session?.role ?? null;

  const pushToast = useCallback((toast: LiveToastItem) => {
    setLiveToasts((prev) => {
      if (prev.some((t) => t.id === toast.id)) return prev;
      return [toast, ...prev].slice(0, 3);
    });
    setTimeout(() => {
      setLiveToasts((prev) => prev.filter((t) => t.id !== toast.id));
    }, 9000);
  }, []);

  const fetchLive = useCallback(
    async (poll = true) => {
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

        // Detect newly arrived alerts in real time & raise in-app + OS notifications
        const incomingAlerts = json.AL || [];
        if (!hasSeededAlertsRef.current) {
          for (const a of incomingAlerts) seenAlertIdsRef.current.add(a.id);
          hasSeededAlertsRef.current = true;
        } else {
          const fresh = incomingAlerts
            .filter((a) => !seenAlertIdsRef.current.has(a.id))
            .sort((a, b) => b.t - a.t);
          for (const a of fresh) seenAlertIdsRef.current.add(a.id);

          for (const a of fresh.slice(0, 3)) {
            const meta = ALERT_KIND_META[a.k];
            const copy = notificationCopyForAlert(a);
            const targetTab: TabId =
              json.user.role === "team" &&
              (copy.tab === "pag" || copy.tab === "rev")
                ? copy.tab === "pag"
                  ? "agenda"
                  : "alertas"
                : copy.tab;
            pushToast({
              id: a.id,
              title: copy.title,
              body: copy.body,
              color: meta?.hex || "#0EC0E0",
              targetTab,
            });
            void showForegroundBrowserNotification({
              title: copy.title,
              body: copy.body,
              url: `/?tab=${targetTab}`,
              tag: `nl-fg-${a.id}`,
            });
          }
        }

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
    },
    [pushToast],
  );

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

  const setPull = useCallback((value: number) => {
    pullDistanceRef.current = value;
    setPullDistance(value);
  }, []);

  const runPullRefresh = useCallback(async () => {
    if (pullRefreshingRef.current) return;
    pullRefreshingRef.current = true;
    setPullRefreshing(true);
    setPull(64);

    try {
      await fetchLive(true);
    } finally {
      pullRefreshingRef.current = false;
      setPullRefreshing(false);
      setPull(0);
    }
  }, [fetchLive, setPull]);

  const handlePullStart = useCallback(
    (event: React.TouchEvent<HTMLElement>) => {
      const main = mainScrollRef.current;
      if (!main || pullRefreshingRef.current || syncing || event.touches.length !== 1) {
        return;
      }
      if (main.scrollTop > 0) return;
      pullStartRef.current = { y: event.touches[0].clientY };
    },
    [syncing],
  );

  const handlePullMove = useCallback(
    (event: React.TouchEvent<HTMLElement>) => {
      const start = pullStartRef.current;
      const main = mainScrollRef.current;
      if (!start || !main || pullRefreshingRef.current) return;
      if (main.scrollTop > 0) {
        pullStartRef.current = null;
        setPull(0);
        return;
      }
      if (event.touches.length !== 1) return;
      const delta = event.touches[0].clientY - start.y;
      if (delta <= 0) {
        setPull(0);
        return;
      }
      setPull(Math.min(96, delta * 0.6));
    },
    [setPull],
  );

  const handlePullEnd = useCallback(() => {
    if (!pullStartRef.current) return;
    pullStartRef.current = null;
    if (pullRefreshingRef.current) return;
    if (pullDistanceRef.current >= 64) {
      void runPullRefresh();
    } else {
      setPull(0);
    }
  }, [runPullRefresh, setPull]);

  const handlePullCancel = useCallback(() => {
    pullStartRef.current = null;
    if (!pullRefreshingRef.current) setPull(0);
  }, [setPull]);

  const openTeamsFromSettings = useCallback(() => {
    setAdminOpen(false);
    window.setTimeout(() => setTeamsOpen(true), 260);
  }, []);

  // Boot + handle OAuth callback & notification deep-links (`?tab=...`, `?gmail=connected`)
  useEffect(() => {
    setPushCaps(detectPushCapabilities());
    void ensureServiceWorkerRegistration().then(() => syncExistingPushSubscription());

    if (!sessionEmail) {
      bootedForRef.current = null;
      return;
    }
    if (bootedForRef.current === sessionEmail) return;
    bootedForRef.current = sessionEmail;

    const params = new URLSearchParams(window.location.search);
    const gmailParam = params.get("gmail");
    const gmailError = params.get("gmail_error");
    const tabParam = params.get("tab") as TabId | null;

    if (
      tabParam &&
      (sessionRole === "team"
        ? ["agenda", "semana", "alertas"].includes(tabParam)
        : ["agenda", "semana", "alertas", "pag", "rev"].includes(tabParam))
    ) {
      setTab(tabParam);
    }

    if (gmailParam || gmailError || tabParam) {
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
  }, [sessionEmail, sessionRole, fetchLive, triggerSync]);

  // Real-time stream: SSE (/api/events) + Supabase Realtime + Service Worker message bridge + 15s live poll
  useEffect(() => {
    if (!sessionEmail) return;

    // 1. SSE real-time stream
    const sse = new EventSource("/api/events");
    sse.addEventListener("update", () => {
      void fetchLive(false);
    });

    // 2. Supabase Realtime WebSocket subscription (works across Vercel serverless instances)
    const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supaAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const supaClient =
      supaUrl && supaAnon ? createClient(supaUrl, supaAnon) : null;
    const supaChannel = supaClient
      ? supaClient
          .channel("nl-sync-realtime")
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "nl_sync_events" },
            () => {
              void fetchLive(false);
            },
          )
          .subscribe()
      : null;

    // 3. Service Worker push bridge
    const onSwMessage = (ev: MessageEvent) => {
      if (ev.data?.type === "NL_PUSH_RECEIVED") {
        const p = ev.data.payload as { title?: string; body?: string; url?: string; tag?: string };
        const rawTab: TabId = p?.url?.includes("tab=pag")
          ? "pag"
          : p?.url?.includes("tab=rev")
            ? "rev"
            : p?.url?.includes("tab=agenda")
              ? "agenda"
              : "alertas";
        const targetTab: TabId =
          sessionRole === "team" && (rawTab === "pag" || rawTab === "rev")
            ? rawTab === "pag"
              ? "agenda"
              : "alertas"
            : rawTab;
        if (p?.title) {
          pushToast({
            id: p.tag || `sw-${Date.now()}`,
            title: p.title,
            body: p.body || "",
            color: "#0EC0E0",
            targetTab,
          });
        }
        void fetchLive(false);
      } else if (ev.data?.type === "NL_NOTIFICATION_CLICK") {
        const urlStr = String(ev.data.url || "");
        if (urlStr.includes("tab=pag")) setTab(sessionRole === "team" ? "agenda" : "pag");
        else if (urlStr.includes("tab=rev")) setTab(sessionRole === "team" ? "alertas" : "rev");
        else if (urlStr.includes("tab=agenda")) setTab("agenda");
        else setTab("alertas");
      }
    };
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", onSwMessage);
    }

    // 4. Active 60s foreground Gmail poll + 15s live cleaning timer tick
    const timer = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (
        document.visibilityState === "visible" &&
        data?.gmailConnected &&
        !syncing &&
        now - lastPollRef.current >= 60_000
      ) {
        void fetchLive(true);
      }
    }, 15_000);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        const now = Date.now();
        setNowMs(now);
        setPushCaps(detectPushCapabilities());
        if (now - lastPollRef.current > 20_000) {
          void fetchLive(Boolean(data?.gmailConnected));
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      sse.close();
      if (supaClient && supaChannel) {
        void supaClient.removeChannel(supaChannel);
      }
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", onSwMessage);
      }
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [sessionEmail, sessionRole, data?.gmailConnected, syncing, fetchLive, pushToast]);

  const todayParts = etParts(nowMs);
  const daysStrip = useMemo(() => {
    const base = etParts(nowMs);
    return Array.from({ length: 8 }, (_, i) => addDays(base, i));
  }, [nowMs]);

  useEffect(() => {
    setDismissedAlerts(readDismissedAlerts());
  }, []);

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
      if (dismissedAlerts[item.id]) continue;
      if (etParts(item.t).key !== todayParts.key) continue;
      if (!CRITICAL_ALERT_KINDS.has(item.k)) continue;
      const meta = ALERT_KIND_META[item.k];
      if (meta) aCount++;
      if (meta?.tab === "p") pCount++;
    }
    return { alertBadgeCount: aCount, payBadgeCount: pCount };
  }, [data, dismissedAlerts, todayParts.key]);

  useEffect(() => {
    if (!data) return;
    const badgeTotal = session?.role === "team" ? alertBadgeCount : alertBadgeCount + payBadgeCount;
    syncAppBadge(badgeTotal);
  }, [data, session?.role, alertBadgeCount, payBadgeCount]);

  useEffect(() => {
    if (session?.role === "team" && (tab === "pag" || tab === "rev")) {
      setTab("agenda");
    }
  }, [session?.role, tab]);

  const handleDismissAlert = useCallback(
    (alertId: string) => {
      if (!alertId) return;
      setDismissedAlerts((prev) => {
        if (prev[alertId]) return prev;
        const keys = Object.keys(prev);
        const trimmed =
          keys.length >= 450
            ? Object.fromEntries(keys.slice(-400).map((k) => [k, 1 as const]))
            : { ...prev };
        const next: Record<string, 1> = { ...trimmed, [alertId]: 1 };
        try {
          window.localStorage.setItem(DISMISSED_ALERTS_KEY, JSON.stringify(Object.keys(next)));
        } catch {
          /* ignore */
        }

        let remaining = 0;
        if (data) {
          const todayKey = etParts(nowMs).key;
          for (const item of data.AL) {
            if (next[item.id]) continue;
            if (etParts(item.t).key !== todayKey) continue;
            if (!CRITICAL_ALERT_KINDS.has(item.k)) continue;
            const meta = ALERT_KIND_META[item.k];
            if (meta) remaining++;
          }
        }
        syncAppBadge(remaining);
        void closeAlertNotifications(alertId, remaining === 0);
        return next;
      });
    },
    [data, nowMs],
  );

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

  async function handleSetConfirmation(
    key: string,
    status: "pending" | "confirmed" | "cancelled",
  ) {
    const previous = data?.confirmations ?? {};
    const optimistic = { ...previous };
    if (status === "pending") {
      delete optimistic[key];
    } else {
      optimistic[key] = {
        status,
        by: session?.email ?? "",
        at: Date.now(),
      };
    }
    setData((prev) => (prev ? { ...prev, confirmations: optimistic } : prev));

    const res = await fetch("/api/ops/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, status }),
    });
    if (!res.ok) {
      setData((prev) => (prev ? { ...prev, confirmations: previous } : prev));
      pushToast({
        id: `confirm-err-${Date.now()}`,
        title: "Não foi possível salvar",
        body: "A confirmação voltou ao estado anterior. Tente de novo.",
        color: "#D93636",
        targetTab: "agenda",
      });
      return;
    }

    const json = (await res.json()) as {
      confirmation: BookingConfirmation | null;
    };
    setData((prev) => {
      if (!prev) return prev;
      const next = { ...prev.confirmations };
      if (json.confirmation) next[key] = json.confirmation;
      else delete next[key];
      return { ...prev, confirmations: next };
    });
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

  async function handleUpdateCommission(commissionPct: number) {
    const res = await fetch("/api/ops/crm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ commissionPct }),
    });
    if (res.ok) {
      const json = (await res.json()) as { commissionPct: number };
      setData((prev) => (prev ? { ...prev, commissionPct: json.commissionPct } : prev));
    }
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

  async function handleEnablePush(forceNew = false) {
    const res = await enablePushNotifications(forceNew);
    setPushCaps(detectPushCapabilities());
    if (res.ok) {
      setPushBannerDismissed(true);
      pushToast({
        id: `push-ok-${Date.now()}`,
        title: forceNew
          ? "Push reativado neste aparelho"
          : "Notificações em tempo real ativadas",
        body: forceNew
          ? "A inscrição foi renovada e volta a receber alertas."
          : "Todo novo alerta ou pagamento aparecerá automaticamente aqui e no seu aparelho.",
        color: "#1F9D5A",
        targetTab: "alertas",
      });
    }
    return res;
  }

  async function handleTestPush() {
    await fetch("/api/push/test", { method: "POST" });
  }

  async function handleSendBroadcast(payload: {
    title: string;
    message: string;
    audience: "team" | "all";
  }): Promise<{
    sent: number;
    totalTargets: number;
    whatsapp?: { configured: boolean; ok: boolean; error?: string };
  }> {
    const res = await fetch("/api/push/broadcast", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      error?: string;
      sent?: number;
      totalTargets?: number;
      whatsapp?: { configured: boolean; ok: boolean; error?: string };
    };
    if (!res.ok || !json.ok) {
      throw new Error(json.error || "Não foi possível enviar o aviso.");
    }
    await fetchLive(false);
    return {
      sent: json.sent || 0,
      totalTargets: json.totalTargets || 0,
      whatsapp: json.whatsapp,
    };
  }

  const handleSplashComplete = useCallback(() => {
    setSplashActive(false);
  }, []);

  if (splashActive) {
    return (
      <SplashLaunchScreen durationMs={3000} onComplete={handleSplashComplete} />
    );
  }

  if (!session) {
    return (
      <LoginScreen
        onSuccess={(user) => {
          setSession(user);
          setTab("agenda");
          setLoading(true);
          setSplashActive(true);
          void fetchLive(true);
        }}
      />
    );
  }

  const isAdmin = session.role === "admin";
  const allBookings = data ? Object.values(data.O) : [];
  const gmailConnected = Boolean(data?.gmailConnected);
  const liveLabel = isAdmin
    ? syncing
      ? "Sincronizando Gmail…"
      : gmailConnected
        ? data?.lastSyncAt
          ? `Ao vivo · ${formatTime(etParts(data.lastSyncAt).min)}`
          : "Gmail conectado"
        : "Gmail pendente"
    : syncing
      ? "Atualizando agenda…"
      : gmailConnected
        ? data?.lastSyncAt
          ? `Agenda ao vivo · ${formatTime(etParts(data.lastSyncAt).min)}`
          : "Agenda conectada"
        : "Agenda da Equipe";

  return (
    <div className="nl-app-shell h-[100dvh] w-full overflow-hidden bg-[var(--nl-bg)] text-[var(--nl-ink)] flex flex-col">
      {/* Native fixed mobile shell: header locked top, main scrolls inside, nav locked bottom */}
      <div className="w-full max-w-[520px] mx-auto h-full flex flex-col bg-[var(--nl-bg)] sm:shadow-2xl sm:border-x sm:border-[var(--nl-border)] overflow-hidden">
        {/* Fixed Deep Navy Brand Header */}
        <header className="nl-app-header flex-none z-30 bg-[#0A2E3C] text-white pt-[max(12px,env(safe-area-inset-top))] pb-3 shadow-md">
          <div className="nl-header-content nl-shell-gutter">
            {/* Top row */}
            <div className="nl-header-row flex items-center justify-between gap-2">
              <div className="nl-header-brand flex items-center gap-2.5 min-w-0">
                <BrandSparkleIcon className="nl-brand-icon w-9 h-9 rounded-xl shadow-xs flex-none" />
                <div className="nl-header-copy min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h1 className="nl-header-title text-[19px] font-extrabold tracking-tight leading-none">
                      North Live
                    </h1>
                    {!isAdmin ? (
                      <span className="px-2 py-0.5 rounded-full bg-[#0EC0E0]/20 border border-[#0EC0E0]/40 text-[#46D3EC] text-[10px] font-extrabold uppercase tracking-wider leading-none">
                        Equipe
                      </span>
                    ) : null}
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
                    <span className="nl-header-live text-[11.5px] font-medium text-[#D7E5EA] truncate tabular-nums">
                      {liveLabel}
                    </span>
                  </div>
                </div>
              </div>

              <div className="nl-header-actions flex items-center gap-1.5 flex-none">
                <button
                  type="button"
                  onClick={() => setAdminOpen(true)}
                  aria-label={isAdmin ? "Conta, conexão Google e equipes" : "Conta da equipe"}
                  className="w-11 min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center nl-tap relative"
                >
                  <Settings className="w-4 h-4 text-[#D7E5EA]" aria-hidden="true" />
                  {!gmailConnected && isAdmin ? (
                    <span className="w-2.5 h-2.5 rounded-full bg-[#E2701A] border-2 border-[#0A2E3C] absolute -top-0.5 -right-0.5" />
                  ) : null}
                </button>
              </div>
            </div>

            {/* 8-Day Horizontal Strip (Hoje + 7 dias) */}
            <div
              className="nl-day-strip flex gap-2 overflow-x-auto no-scrollbar mt-3 pb-0.5"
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
                      setTab("agenda");
                      if (tab !== "agenda") {
                        mainScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                      }
                    }}
                    className={`nl-day-item flex-none min-w-[78px] rounded-2xl px-3 py-2 text-left border nl-tap ${
                      active
                        ? "bg-white text-[#0A2E3C] border-white shadow-sm"
                        : "bg-white/10 text-white border-white/15 hover:bg-white/15"
                    }`}
                  >
                    <span
                      className={`nl-day-label block text-[11px] font-medium ${
                        active ? "text-[#086A80]" : "text-[#B3C8D1]"
                      }`}
                    >
                      {idx === 0 ? "hoje" : weekdayShort(day)} {shortDate(day.key)}
                    </span>
                    <b className="nl-day-count block text-[19px] font-extrabold leading-tight tabular-nums mt-0.5">
                      {count}
                    </b>
                    <span
                      className={`nl-day-caption block text-[10.5px] ${
                        active ? "text-[#52666e]" : "text-[#B3C8D1]"
                      }`}
                    >
                      limpezas
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        {/* Main Scrollable Body */}
        <main
          ref={mainScrollRef}
          onTouchStart={handlePullStart}
          onTouchMove={handlePullMove}
          onTouchEnd={handlePullEnd}
          onTouchCancel={handlePullCancel}
          className="nl-main-scroll nl-shell-gutter relative flex-1 min-h-0 overflow-y-auto overscroll-y-contain nl-scroll-region pt-4 pb-6"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-center"
            style={{
              opacity: pullRefreshing
                ? 1
                : Math.min(1, pullDistance / 64),
              transform: `translate3d(0, ${pullDistance - 48}px, 0)`,
              transition: pullStartRef.current
                ? "none"
                : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease",
            }}
          >
            <span className="w-9 h-9 rounded-full bg-[var(--nl-surface)] border border-[var(--nl-border)] shadow-md flex items-center justify-center text-[#0A7A92] dark:text-[#46D3EC]">
              {pullRefreshing ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowDown
                  className={`w-4 h-4 transition-transform duration-200 ${
                    pullDistance >= 64 ? "rotate-180" : ""
                  }`}
                />
              )}
            </span>
          </div>
          <span role="status" aria-live="polite" className="sr-only">
            {pullRefreshing ? "Atualizando…" : ""}
          </span>
          <div
            className="space-y-4"
            style={{
              transform: `translate3d(0, ${pullDistance}px, 0)`,
              transition: pullStartRef.current
                ? "none"
                : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
              willChange: pullDistance > 0 ? "transform" : undefined,
            }}
          >
          {/* Live Real-Time In-App Notification Toasts */}
          {liveToasts.length > 0 ? (
            <div
              role="status"
              aria-live="polite"
              className="space-y-2"
            >
              {liveToasts.map((toast) => (
                <div
                  key={toast.id}
                  style={{ borderLeftColor: toast.color }}
                  className="nl-toast-enter rounded-2xl bg-[#0A2E3C] text-white border border-[#0EC0E0]/40 border-l-[6px] p-3.5 shadow-xl flex items-start justify-between gap-2.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setTab(toast.targetTab);
                      setLiveToasts((prev) => prev.filter((t) => t.id !== toast.id));
                    }}
                    className="flex-1 text-left min-w-0"
                  >
                    <div className="min-w-0">
                      <b className="block text-xs font-bold leading-snug">
                        {toast.title}
                      </b>
                      {toast.body ? (
                        <span className="block text-[11.5px] text-[#D7E5EA] mt-0.5">
                          {toast.body}
                        </span>
                      ) : null}
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label="Dispensar alerta"
                    onClick={() =>
                      setLiveToasts((prev) => prev.filter((t) => t.id !== toast.id))
                    }
                    className="w-11 h-11 -mr-1 -mt-1 rounded-lg flex items-center justify-center text-[#B3C8D1] hover:bg-white/10 flex-none"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {/* iPhone PWA Install & Notification Permission Banner */}
          {!pushBannerDismissed ? (
            <NotificationPromptBanner
              caps={pushCaps}
              onEnablePush={handleEnablePush}
              onDismiss={() => setPushBannerDismissed(true)}
            />
          ) : null}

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
                className="w-full min-h-[48px] rounded-2xl bg-white hover:bg-[#F4FAFD] text-[#12222A] font-bold text-sm flex items-center justify-center gap-2.5 shadow-md nl-tap"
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
            <TabErrorBoundary
              resetKey={tab}
              onReset={() => setTab("agenda")}
            >
              <div key={tab} className="nl-screen-enter">
              {tab === "agenda" ? (
                <AgendaView
                  role={session.role}
                  selectedDay={selectedDay}
                  bookingsByKey={data.O}
                  events={data.EV}
                  alerts={data.AL}
                  teams={data.teams}
                  paidManual={data.paidManual}
                  hiddenBookings={data.hiddenBookings}
                  confirmations={data.confirmations}
                  gmailConnected={gmailConnected}
                  nowMs={nowMs}
                  onSaveManualPay={handleSaveManualPay}
                  onToggleHide={handleToggleHide}
                  onSetConfirmation={handleSetConfirmation}
                />
              ) : null}

              {tab === "semana" ? (
                <WeekOverviewView
                  role={session.role}
                  bookingsByKey={data.O}
                  events={data.EV}
                  teams={data.teams}
                  hiddenBookings={data.hiddenBookings}
                  nowMs={nowMs}
                  onSelectDay={(dayKey) => {
                    setSelectedDay(dayKey);
                    setTab("agenda");
                    mainScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                />
              ) : null}

              {tab === "alertas" ? (
                <AlertsAndPaymentsView
                  mode="alertas"
                  alerts={data.AL}
                  bookingsByKey={data.O}
                  hiddenBookings={data.hiddenBookings}
                  dismissedAlerts={dismissedAlerts}
                  onDismissAlert={handleDismissAlert}
                  paidManual={data.paidManual}
                  nowMs={nowMs}
                />
              ) : null}

              {isAdmin && tab === "pag" ? (
                <FinancialHubView
                  alerts={data.AL}
                  bookingsByKey={data.O}
                  events={data.EV}
                  teams={data.teams}
                  hiddenBookings={data.hiddenBookings}
                  dismissedAlerts={dismissedAlerts}
                  onDismissAlert={handleDismissAlert}
                  paidManual={data.paidManual}
                  commissionPct={data.commissionPct ?? 50}
                  nowMs={nowMs}
                  onSaveManualPay={handleSaveManualPay}
                  onUpdateCommission={handleUpdateCommission}
                />
              ) : null}

              {isAdmin && tab === "rev" ? (
                <QualityHubView
                  alerts={data.AL}
                  events={data.EV}
                  bookingsByKey={data.O}
                  teams={data.teams}
                  nowMs={nowMs}
                />
              ) : null}
              </div>
            </TabErrorBoundary>
          ) : null}
          </div>
        </main>

        {/* iOS Frosted Bottom Tab Bar (permanently locked at shell bottom) */}
        <nav
          aria-label="Seções"
          onPointerDown={primeNavAudio}
          className="nl-bottom-nav flex-none z-40 w-full bg-[var(--nl-surface)]/95 backdrop-blur-xl border-t border-[var(--nl-border)] pb-[env(safe-area-inset-bottom,0px)]"
        >
          <div className={`grid ${isAdmin ? "grid-cols-5" : "grid-cols-3"}`}>
            {(isAdmin
              ? ([
                  { id: "agenda", label: "Agenda", Icon: CalendarDays, badge: 0 },
                  { id: "semana", label: "Semana", Icon: CalendarRange, badge: 0 },
                  { id: "alertas", label: "Alertas", Icon: Bell, badge: alertBadgeCount },
                  { id: "pag", label: "Financeiro", Icon: DollarSign, badge: payBadgeCount },
                  { id: "rev", label: "Qualidade", Icon: Award, badge: 0 },
                ] as const)
              : ([
                  { id: "agenda", label: "Agenda", Icon: CalendarDays, badge: 0 },
                  { id: "semana", label: "Semana", Icon: CalendarRange, badge: 0 },
                  { id: "alertas", label: "Alertas", Icon: Bell, badge: alertBadgeCount },
                ] as const)
            ).map(({ id, label, Icon, badge }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => {
                    playNavClickSound();
                    setTab(id);
                    mainScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className={`nl-tab-button relative min-h-[58px] py-2 px-1 flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold nl-tap-sm ${
                    active
                      ? "text-[#0A7A92] dark:text-[#0EC0E0]"
                      : "text-[var(--nl-muted)]"
                  }`}
                >
                  <span
                    className={`absolute top-0 left-1/4 right-1/4 h-[3px] rounded-b-full bg-[#0EC0E0] transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                      active ? "opacity-100 scale-x-100" : "opacity-0 scale-x-0"
                    }`}
                  />
                  <div
                    className={`relative transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      active ? "scale-110 -translate-y-0.5" : "scale-100"
                    }`}
                  >
                    <Icon className="w-5 h-5" aria-hidden="true" />
                    {badge > 0 ? (
                      <span className="absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#D93636] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                        {badge}
                      </span>
                    ) : null}
                  </div>
                  <span className="nl-tab-label">{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Modals */}
      {data ? (
        <>
          {isAdmin ? (
            <TeamsModal
              open={teamsOpen}
              onClose={() => setTeamsOpen(false)}
              bookingsByKey={data.O}
              events={data.EV}
              teams={data.teams}
              onSaveTeams={handleSaveTeams}
            />
          ) : null}
          <AdminGoogleModal
            open={adminOpen}
            onClose={() => setAdminOpen(false)}
            userEmail={session.email}
            role={session.role}
            gmailConnected={gmailConnected}
            gmailEmail={data.gmailEmail}
            lastSyncAt={data.lastSyncAt}
            recurring={data.recurring}
            pushCaps={pushCaps}
            onEnablePush={handleEnablePush}
            onTestPush={handleTestPush}
            onSendBroadcast={handleSendBroadcast}
            onTriggerFullSync={() => triggerSync(true)}
            onDisconnectGmail={handleDisconnectGmail}
            onSaveRecurring={handleSaveRecurring}
            onOpenTeams={openTeamsFromSettings}
            onLogout={handleLogout}
          />
        </>
      ) : null}
    </div>
  );
}
