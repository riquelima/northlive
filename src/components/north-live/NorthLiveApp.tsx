"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { createClient } from "@supabase/supabase-js";
import {
  AlertTriangle,
  ArrowDown,
  BadgeCheck,
  Banknote,
  Bell,
  CalendarDays,
  CalendarRange,
  RefreshCw,
  Search,
  Settings,
  UserPlus,
  X,
} from "./fa-icons";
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
import { useSwipeBack } from "@/lib/client/use-swipe-back";
import { useTabSwipe } from "@/lib/client/use-tab-swipe";
import {
  installClientErrorCapture,
  recordClientError,
  recordPerf,
} from "@/lib/client/app-health";
import {
  enqueueOperation,
  flushOperationQueue,
} from "@/lib/client/offline-queue";
import { hapticCancel, hapticSuccess } from "@/lib/client/haptics";
import { applyPwaUpdate, initPwaUpdates } from "@/lib/client/pwa-update";
import { notificationCopyForAlert } from "@/lib/north-live/notification-copy";
import {
  ALERT_KIND_META,
  CRITICAL_ALERT_KINDS,
  isBookingVisible,
} from "@/lib/north-live/schedule-engine";
import { etParts } from "@/lib/north-live/time";
import type {
  ActivityItem,
  AlertItem,
  BookingConfirmation,
  LeadItem,
  ManualPaymentEntry,
  RecurringRule,
  ScheduledBooking,
  StatusEvent,
  UserSession,
} from "@/lib/north-live/types";
import { AgendaView } from "./AgendaView";
import { BrandSparkleIcon, GoogleLogoIcon } from "./BrandLogo";
import { LoginScreen } from "./LoginScreen";
import { NotificationPromptBanner } from "./NotificationPromptBanner";
import {
  GlobalSearch,
  NotificationCenter,
  type NotificationItem,
} from "./AppOverlays";
import { SplashLaunchScreen } from "./SplashLaunchScreen";
import { TabErrorBoundary } from "./TabErrorBoundary";

function TabSkeleton() {
  return (
    <div className="space-y-2.5" aria-busy="true">
      {[1, 2, 3, 4].map((i) => (
        <div
          key={i}
          className="h-24 rounded-[20px] bg-[var(--nl-surface)] border border-[var(--nl-border)] animate-pulse"
        />
      ))}
    </div>
  );
}

const WeekOverviewView = dynamic(() => import("./WeekOverviewView").then((m) => m.WeekOverviewView), {
  ssr: false,
  loading: TabSkeleton,
});
const AlertsAndPaymentsView = dynamic(
  () => import("./AlertsAndPaymentsView").then((m) => m.AlertsAndPaymentsView),
  { ssr: false, loading: TabSkeleton },
);
const FinancialHubView = dynamic(
  () => import("./FinancialHubView").then((m) => m.FinancialHubView),
  { ssr: false, loading: TabSkeleton },
);
const QualityHubView = dynamic(
  () => import("./QualityHubView").then((m) => m.QualityHubView),
  { ssr: false, loading: TabSkeleton },
);
const LeadsView = dynamic(() => import("./LeadsView").then((m) => m.LeadsView), {
  ssr: false,
  loading: TabSkeleton,
});
const SettingsView = dynamic(
  () => import("./SettingsView").then((m) => m.SettingsView),
  { ssr: false, loading: TabSkeleton },
);
const TeamsView = dynamic(() => import("./TeamsView").then((m) => m.TeamsView), {
  ssr: false,
  loading: TabSkeleton,
});

type TabId = "agenda" | "semana" | "alertas" | "pag" | "rev" | "lead";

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
  LD: LeadItem[];
  commissionPct?: number;
  teams: Record<string, string>;
  recurring: RecurringRule[];
  paidManual: Record<string, ManualPaymentEntry>;
  hiddenBookings: Record<string, 1 | -1>;
  confirmations: Record<string, BookingConfirmation>;
  activity?: ActivityItem[];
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
  const [screen, setScreen] = useState<"tabs" | "settings" | "teams">("tabs");
  const [navDir, setNavDir] = useState<"forward" | "back">("forward");
  const [selectedDay, setSelectedDay] = useState<string>(() => etParts(Date.now()).key);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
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

  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [offlineSavedAt, setOfflineSavedAt] = useState<number | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [seenNotifs, setSeenNotifs] = useState<Record<string, 1>>({});
  const [kbInset, setKbInset] = useState(0);
  const [focusedLeadId, setFocusedLeadId] = useState<string | null>(null);
  const [focusedBookingKey, setFocusedBookingKey] = useState<string | null>(null);

  const perfStartRef = useRef<number>(typeof performance !== "undefined" ? performance.now() : 0);
  const perfReadyRef = useRef(false);
  const tabSwitchStartRef = useRef<number>(0);
  const hasDataRef = useRef(false);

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

        hasDataRef.current = true;
        if (!perfReadyRef.current) {
          perfReadyRef.current = true;
          recordPerf("primeiros-dados", performance.now() - perfStartRef.current);
        }
        try {
          const trimmed = {
            ...json,
            EV: (json.EV || []).slice(-400),
            AL: (json.AL || []).slice(-300),
          };
          window.localStorage.setItem(
            "nl_cache_v1",
            JSON.stringify({ at: Date.now(), payload: trimmed }),
          );
        } catch {
          /* cache is best-effort */
        }
        setOfflineSavedAt(null);
        setData(json);
        setSession((prev) =>
          prev && prev.email === json.user.email && prev.role === json.user.role
            ? prev
            : json.user,
        );
        lastPollRef.current = Date.now();
      } catch {
        // Offline: fall back to the cached snapshot when we have nothing yet.
        if (!hasDataRef.current) {
          try {
            const raw = window.localStorage.getItem("nl_cache_v1");
            if (raw) {
              const cached = JSON.parse(raw) as { at: number; payload: LivePayload };
              hasDataRef.current = true;
              setOfflineSavedAt(cached.at);
              setData(cached.payload);
              setSession(cached.payload.user);
            }
          } catch {
            /* retain last state on transient network error */
          }
        }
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

  type ViewSnapshot = { screen: "tabs" | "settings" | "teams"; tab: TabId };
  const viewStackRef = useRef<ViewSnapshot[]>([]);
  const viewRef = useRef<ViewSnapshot>({ screen, tab });
  viewRef.current = { screen, tab };

  const pushView = useCallback(() => {
    viewStackRef.current = [
      ...viewStackRef.current.slice(-19),
      viewRef.current,
    ];
  }, []);

  const goBack = useCallback(() => {
    const prev = viewStackRef.current.pop();
    if (prev) {
      setNavDir("back");
      setScreen(prev.screen);
      setTab(prev.tab);
      mainScrollRef.current?.scrollTo({ top: 0 });
      return;
    }
    if (viewRef.current.screen !== "tabs") {
      setNavDir("back");
      setScreen("tabs");
      mainScrollRef.current?.scrollTo({ top: 0 });
    }
  }, []);

  useSwipeBack(goBack);

  const tabOrder: TabId[] = session?.role === "team"
    ? ["agenda", "semana", "alertas"]
    : ["agenda", "semana", "alertas", "pag", "rev", "lead"];
  useTabSwipe(
    screen === "tabs" && !notifOpen && !searchOpen,
    () => {
      const i = tabOrder.indexOf(tab);
      if (i >= 0 && i < tabOrder.length - 1) switchTab(tabOrder[i + 1]);
    },
    () => {
      const i = tabOrder.indexOf(tab);
      if (i > 0) switchTab(tabOrder[i - 1]);
    },
  );

  const openSettings = useCallback(() => {
    pushView();
    setNavDir("forward");
    setScreen("settings");
    mainScrollRef.current?.scrollTo({ top: 0 });
  }, [pushView]);

  const openTeams = useCallback(() => {
    pushView();
    setNavDir("forward");
    setScreen("teams");
    mainScrollRef.current?.scrollTo({ top: 0 });
  }, [pushView]);

  const switchTab = useCallback(
    (id: TabId) => {
      tabSwitchStartRef.current = performance.now();
      if (id !== tab) pushView();
      const order: TabId[] = ["agenda", "semana", "alertas", "pag", "rev", "lead"];
      setNavDir(order.indexOf(id) >= order.indexOf(tab) ? "forward" : "back");
      setTab(id);
      setScreen("tabs");
      mainScrollRef.current?.scrollTo({ top: 0 });
    },
    [pushView, tab],
  );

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
    const leadParam = params.get("lead");
    const bookingParam = params.get("booking");
    if (leadParam) {
      setFocusedLeadId(leadParam);
      if (sessionRole !== "team") setTab("lead");
    }
    if (bookingParam) {
      setFocusedBookingKey(bookingParam);
      setTab("agenda");
    }

    if (
      tabParam &&
      (sessionRole === "team"
        ? ["agenda", "semana", "alertas"].includes(tabParam)
        : ["agenda", "semana", "alertas", "pag", "rev", "lead"].includes(tabParam))
    ) {
      setTab(tabParam);
    }

    if (gmailParam || gmailError || tabParam || leadParam || bookingParam) {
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
        const leadMatch = /lead=([^&]+)/.exec(urlStr);
        const bookingMatch = /booking=([^&]+)/.exec(urlStr);
        if (leadMatch) {
          setFocusedLeadId(decodeURIComponent(leadMatch[1]));
          setTab(sessionRole === "team" ? "alertas" : "lead");
        } else if (bookingMatch) {
          setFocusedBookingKey(decodeURIComponent(bookingMatch[1]));
          setTab("agenda");
        } else if (urlStr.includes("tab=pag")) setTab(sessionRole === "team" ? "agenda" : "pag");
        else if (urlStr.includes("tab=rev")) setTab(sessionRole === "team" ? "alertas" : "rev");
        else if (urlStr.includes("tab=lead")) setTab(sessionRole === "team" ? "alertas" : "lead");
        else if (urlStr.includes("tab=agenda")) setTab("agenda");
        else setTab("alertas");
      }
    };
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", onSwMessage);
    }

    // 4. Active 5 min foreground Gmail poll + 15s live cleaning timer tick
    const timer = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (
        document.visibilityState === "visible" &&
        data?.gmailConnected &&
        !syncing &&
        now - lastPollRef.current >= 300_000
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

  // Keep the last controls reachable when the software keyboard is open.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = window.requestAnimationFrame(() => {
        const inset = Math.max(
          0,
          window.innerHeight - vv.height - vv.offsetTop,
        );
        const rounded = inset > 120 ? Math.round(inset) : 0;
        setKbInset(rounded);
        document.documentElement.style.setProperty(
          "--kb-inset",
          `${rounded}px`,
        );
      });
    };
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    update();
    return () => {
      cancelAnimationFrame(raf);
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      document.documentElement.style.removeProperty("--kb-inset");
    };
  }, []);

  // Measure tab switches and preload the other screens while idle.
  const prevScreenRef = useRef<string>("agenda");
  useEffect(() => {
    const current = screen === "tabs" ? tab : screen;
    if (prevScreenRef.current !== current) {
      if (tabSwitchStartRef.current > 0) {
        recordPerf(`troca:${current}`, performance.now() - tabSwitchStartRef.current);
        tabSwitchStartRef.current = 0;
      }
      prevScreenRef.current = current;
    }
  }, [screen, tab]);

  useEffect(() => {
    if (!data) return;
    const idle = window.requestIdleCallback?.bind(window);
    const run = () => {
      void import("./WeekOverviewView");
      void import("./AlertsAndPaymentsView");
      void import("./FinancialHubView");
      void import("./QualityHubView");
      void import("./LeadsView");
      void import("./SettingsView");
      void import("./TeamsView");
    };
    if (idle) {
      const id = idle(run, { timeout: 4000 });
      return () => window.cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(run, 1500);
    return () => window.clearTimeout(t);
  }, [data]);

  // Capture unexpected errors, check for a new app version and flush the
  // offline queue whenever connectivity returns.
  useEffect(() => {
    const onChunkError = (event: ErrorEvent) => {
      const message = String(event.message || "");
      if (
        /Failed to find Server Action|ChunkLoadError|Loading chunk/i.test(
          message,
        )
      ) {
        const last = Number(
          window.sessionStorage.getItem("nl_chunk_reload_at") || 0,
        );
        if (Date.now() - last > 60_000) {
          window.sessionStorage.setItem(
            "nl_chunk_reload_at",
            String(Date.now()),
          );
          setUpdateAvailable(true);
        }
      }
    };
    window.addEventListener("error", onChunkError);
    const uninstall = installClientErrorCapture();
    const stopUpdates = initPwaUpdates(() => setUpdateAvailable(true));
    const flush = () => {
      void flushOperationQueue().then((sent) => {
        if (sent > 0) void fetchLive(false);
      });
    };
    flush();
    window.addEventListener("online", flush);
    return () => {
      uninstall();
      stopUpdates();
      window.removeEventListener("online", flush);
      window.removeEventListener("error", onChunkError);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("nl_notif_seen");
      if (raw) setSeenNotifs(JSON.parse(raw) as Record<string, 1>);
    } catch {
      /* ignore */
    }
  }, []);

  const todayParts = etParts(nowMs);

  useEffect(() => {
    setDismissedAlerts(readDismissedAlerts());
  }, []);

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

  const pendingLeadBadge = useMemo(() => {
    if (!data || session?.role !== "admin") return 0;
    return (data.LD || []).filter(
      (lead) =>
        etParts(lead.t).key === todayParts.key &&
        !lead.call &&
        !seenNotifs[lead.id],
    ).length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, seenNotifs, todayParts.key]);

  useEffect(() => {
    if (!data) return;
    const badgeTotal =
      (session?.role === "team" ? alertBadgeCount : alertBadgeCount + payBadgeCount) +
      pendingLeadBadge;
    syncAppBadge(badgeTotal);
  }, [data, session?.role, alertBadgeCount, payBadgeCount, pendingLeadBadge]);

  // Opening the Leads tab clears its badge, like opening an alert does.
  useEffect(() => {
    if (screen !== "tabs" || tab !== "lead" || !data) return;
    const todayKey = todayParts.key;
    const fresh = (data.LD || []).filter(
      (lead) => etParts(lead.t).key === todayKey && !seenNotifs[lead.id],
    );
    if (!fresh.length) return;
    setSeenNotifs((prev) => {
      const next: Record<string, 1> = { ...prev };
      for (const lead of fresh) next[lead.id] = 1;
      try {
        window.localStorage.setItem(
          "nl_notif_seen",
          JSON.stringify(Object.keys(next).slice(-400)),
        );
      } catch {
        /* ignore */
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, tab, data]);

  useEffect(() => {
    if (session?.role === "team" && (tab === "pag" || tab === "rev" || tab === "lead")) {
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
    hapticSuccess();
    setData((prev) => {
      if (!prev) return prev;
      const next = { ...prev.paidManual };
      if (entry) next[key] = entry;
      else delete next[key];
      return { ...prev, paidManual: next };
    });
    try {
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
      } else {
        void fetchLive(false);
      }
    } catch {
      enqueueOperation({ url: "/api/ops/pay", body: { key, entry }, label: "pagamento" });
      pushToast({
        id: `queue-pay-${Date.now()}`,
        title: "Sem conexão",
        body: "O pagamento ficou guardado e será enviado quando a internet voltar.",
        color: "#E2701A",
        targetTab: "pag",
      });
    }
  }

  async function handleToggleHide(key: string, hide: boolean) {
    hapticSuccess();
    setData((prev) => {
      if (!prev) return prev;
      const next = { ...prev.hiddenBookings };
      if (hide) next[key] = 1;
      else if (next[key] === 1) delete next[key];
      else next[key] = -1;
      return { ...prev, hiddenBookings: next };
    });
    try {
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
      } else {
        void fetchLive(false);
      }
    } catch {
      enqueueOperation({ url: "/api/ops/hide", body: { key, hide }, label: "visibilidade" });
      pushToast({
        id: `queue-hide-${Date.now()}`,
        title: "Sem conexão",
        body: "A alteração ficou guardada e será enviada quando a internet voltar.",
        color: "#E2701A",
        targetTab: "agenda",
      });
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
    if (status === "confirmed") hapticSuccess();
    if (status === "cancelled") hapticCancel();
    setData((prev) => (prev ? { ...prev, confirmations: optimistic } : prev));

    let res: Response;
    try {
      res = await fetch("/api/ops/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, status }),
      });
    } catch {
      enqueueOperation({
        url: "/api/ops/confirm",
        body: { key, status },
        label: "confirmação",
      });
      pushToast({
        id: `queue-confirm-${Date.now()}`,
        title: "Sem conexão",
        body: "A confirmação ficou guardada e será enviada quando a internet voltar.",
        color: "#E2701A",
        targetTab: "agenda",
      });
      return;
    }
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
    viewStackRef.current = [];
    setScreen("tabs");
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

  const notificationItems = useMemo<NotificationItem[]>(() => {
    if (!data) return [];
    const items: NotificationItem[] = [];
    const cutoff = nowMs - 7 * 86_400_000;
    for (const a of data.AL) {
      if (a.t < cutoff) continue;
      const meta = ALERT_KIND_META[a.k];
      if (!meta) continue;
      const booking = Object.values(data.O).find(
        (o) => (a.b && o.id === a.b) || o.k === a.id,
      );
      items.push({
        id: a.id,
        kind: meta.tab === "p" ? "payment" : "alert",
        title: a.cu || meta.label,
        detail: a.d || meta.label,
        at: a.t,
        tab:
          meta.tab === "p"
            ? (session?.role === "admin")
              ? "pag"
              : "agenda"
            : meta.tab === "r"
              ? (session?.role === "admin")
                ? "rev"
                : "alertas"
              : "alertas",
        bookingKey: booking?.k,
        hex: meta.hex,
      });
    }
    for (const lead of data.LD || []) {
      if (lead.t < cutoff) continue;
      items.push({
        id: lead.id,
        kind: "lead",
        title: lead.cu,
        detail: lead.d || "Novo lead",
        at: lead.t,
        tab: session?.role === "admin" ? "lead" : "alertas",
        leadId: lead.id,
        hex: "#0EC0E0",
      });
    }
    return items.sort((a, b) => b.at - a.at).slice(0, 80);
  }, [data, session?.role, nowMs]);

  const unseenNotifCount = useMemo(
    () => notificationItems.filter((item) => !seenNotifs[item.id]).length,
    [notificationItems, seenNotifs],
  );

  const markAllNotifsSeen = useCallback(() => {
    setSeenNotifs((prev) => {
      const next = { ...prev };
      for (const item of notificationItems) next[item.id] = 1;
      const keys = Object.keys(next).slice(-400);
      const trimmed = Object.fromEntries(keys.map((k) => [k, 1 as const]));
      try {
        window.localStorage.setItem("nl_notif_seen", JSON.stringify(keys));
      } catch {
        /* ignore */
      }
      return trimmed;
    });
  }, [notificationItems]);

  const openNotification = useCallback(
    (item: NotificationItem) => {
      setSeenNotifs((prev) => {
        const next: Record<string, 1> = { ...prev, [item.id]: 1 };
        try {
          window.localStorage.setItem("nl_notif_seen", JSON.stringify(Object.keys(next).slice(-400)));
        } catch {
          /* ignore */
        }
        return next;
      });
      setNotifOpen(false);
      if (item.leadId) setFocusedLeadId(item.leadId);
      if (item.bookingKey) {
        setFocusedBookingKey(item.bookingKey);
        const booking = data ? data.O[item.bookingKey] : undefined;
        if (booking) setSelectedDay(booking.day);
      }
      switchTab(item.tab === "lead" && session?.role !== "admin" ? "alertas" : item.tab);
      mainScrollRef.current?.scrollTo({ top: 0 });
    },
    [data, session?.role, switchTab],
  );

  const handleSplashComplete = useCallback(() => {
    setSplashActive(false);
  }, []);

  if (splashActive) {
    return (
      <SplashLaunchScreen durationMs={1200} onComplete={handleSplashComplete} />
    );
  }

  if (!session) {
    return (
      <LoginScreen
        onSuccess={(user) => {
          setSession(user);
          setTab("agenda");
          viewStackRef.current = [];
          setScreen("tabs");
          setNavDir("forward");
          setLoading(true);
          try {
            if (!window.sessionStorage.getItem("nl_splash_seen")) {
              window.sessionStorage.setItem("nl_splash_seen", "1");
              setSplashActive(true);
            }
          } catch {
            setSplashActive(true);
          }
          void fetchLive(true);
        }}
      />
    );
  }

  const isAdmin = session.role === "admin";
  const allBookings = data ? Object.values(data.O) : [];
  const gmailConnected = Boolean(data?.gmailConnected);
  const headerStatus = !isAdmin
    ? "Ao vivo · Atlanta"
    : syncing
      ? "Sincronizando Gmail…"
      : data?.lastSyncStatus === "error"
        ? "Falha ao sincronizar"
        : gmailConnected
          ? "Ao vivo · Atlanta"
          : "Gmail pendente";

  const tabLabels: Record<TabId, string> = {
    agenda: "Agenda",
    semana: "Semana",
    alertas: "Alertas",
    pag: "Caixa",
    rev: "Qualidade",
    lead: "Leads",
  };

  return (
    <div className="nl-app-shell h-[100dvh] w-full overflow-hidden nl-app-bg text-[var(--nl-ink)] flex flex-col">
      <div className="w-full max-w-[520px] mx-auto h-full flex flex-col bg-transparent sm:shadow-2xl sm:border-x sm:border-[var(--nl-border)] overflow-hidden relative">
        <div className="nl-atmosphere" aria-hidden="true" />

        {screen === "tabs" ? (
          <header className="nl-app-header relative flex-none z-30 nl-glass-header text-white pt-[max(10px,env(safe-area-inset-top))] pb-3">
            <div className="px-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <BrandSparkleIcon className="w-9 h-9 rounded-[8px] shrink-0 shadow-sm" />
                  <div className="min-w-0">
                    <img
                      src="/brand/north-cleaning-atl-logo.webp"
                      alt="North Cleaning ATL"
                      width={400}
                      height={188}
                      className="h-5 w-auto object-contain"
                    />
                    <div className="flex items-center gap-1.5 mt-0.5">
                      {!isAdmin ? (
                        <span className="px-1.5 py-0.5 rounded-full bg-[#0ec0e0]/20 border border-[#0ec0e0]/40 text-[#46d3ec] text-[9px] font-extrabold uppercase tracking-wider leading-none">
                          Equipe
                        </span>
                      ) : null}
                      <p className="nl-label text-[#8dddf0] truncate">{headerStatus}</p>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-none">
                  <button
                    type="button"
                    onClick={() => setSearchOpen(true)}
                    aria-label="Buscar no app"
                    className="nl-icon-btn"
                  >
                    <Search className="w-[19px] h-[19px]" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(true)}
                    aria-label="Abrir notificações"
                    className="nl-icon-btn relative"
                  >
                    <Bell className="w-[19px] h-[19px]" aria-hidden="true" />
                    {unseenNotifCount > 0 ? (
                      <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#d93636] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                        {unseenNotifCount > 9 ? "9+" : unseenNotifCount}
                      </span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    onClick={openSettings}
                    aria-label="Abrir configurações"
                    className="nl-icon-btn relative"
                  >
                    <Settings className="w-[19px] h-[19px]" aria-hidden="true" />
                    {!gmailConnected && isAdmin ? (
                      <span className="w-2.5 h-2.5 rounded-full bg-[#e2701a] border-2 border-[#031e29] absolute -top-0.5 -right-0.5" />
                    ) : null}
                  </button>
                </div>
              </div>
            </div>
          </header>
        ) : null}

        <main
          ref={mainScrollRef}
          onTouchStart={handlePullStart}
          onTouchMove={handlePullMove}
          onTouchEnd={handlePullEnd}
          onTouchCancel={handlePullCancel}
          className={`nl-main-scroll relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-x-none overscroll-y-contain nl-scroll-region px-4 pb-6 ${screen === "tabs" ? "pt-4" : "pt-0"}`}
          style={{ paddingBottom: `calc(24px + ${kbInset}px)` }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-center"
            style={{
              opacity: pullRefreshing ? 1 : Math.min(1, pullDistance / 64),
              transform: `translate3d(0, ${pullDistance - 48}px, 0)`,
              transition: pullStartRef.current
                ? "none"
                : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease",
            }}
          >
            <span className="w-9 h-9 rounded-full bg-[var(--nl-surface)] border border-[var(--nl-border)] shadow-md flex items-center justify-center text-[#46d3ec]">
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
            {liveToasts.length > 0 ? (
              <div role="status" aria-live="polite" className="space-y-2">
                {liveToasts.map((toast) => (
                  <div
                    key={toast.id}
                    style={{ borderLeftColor: toast.color }}
                    className="nl-toast-enter rounded-[20px] bg-[#0a2e3c] text-white border border-[#0ec0e0]/40 border-l-[6px] p-3.5 shadow-xl flex items-start justify-between gap-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        switchTab(toast.targetTab);
                        setLiveToasts((prev) => prev.filter((t) => t.id !== toast.id));
                      }}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="min-w-0">
                        <b className="block text-xs font-bold leading-snug">
                          {toast.title}
                        </b>
                        {toast.body ? (
                          <span className="block text-[11.5px] text-[#d7e5ea] mt-0.5">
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
                      className="w-11 h-11 -mr-1 -mt-1 rounded-full flex items-center justify-center text-[#9bb8c4] flex-none"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            {!pushBannerDismissed ? (
              <NotificationPromptBanner
                caps={pushCaps}
                onEnablePush={handleEnablePush}
                onDismiss={() => setPushBannerDismissed(true)}
              />
            ) : null}

            {bannerInfo ? (
              <div className="rounded-[20px] bg-[#0a2e3c] text-white px-4 py-3 text-xs font-semibold flex items-center gap-2.5 shadow-sm border border-[#0ec0e0]/40">
                <RefreshCw className="w-4 h-4 text-[#0ec0e0] animate-spin flex-none" />
                <span>{bannerInfo}</span>
              </div>
            ) : null}

            {updateAvailable ? (
              <div className="nl-glass-card px-4 py-3 flex items-center justify-between gap-3">
                <span className="nl-body-sm text-[var(--nl-ink)] font-semibold">
                  Nova versão disponível — Recarregar
                </span>
                <span className="flex items-center gap-2 flex-none">
                  <button
                    type="button"
                    onClick={() => setUpdateAvailable(false)}
                    className="min-h-[36px] px-3 rounded-full nl-label text-[var(--nl-muted)] nl-press"
                  >
                    Depois
                  </button>
                  <button
                    type="button"
                    onClick={() => void applyPwaUpdate()}
                    className="nl-btn-primary min-h-[36px] px-3 text-[11px]"
                  >
                    Recarregar
                  </button>
                </span>
              </div>
            ) : null}

            {offlineSavedAt ? (
              <div className="rounded-[20px] bg-[#e2701a]/10 border border-[#e2701a]/30 text-[var(--nl-warn-text)] px-3.5 py-2.5 text-xs font-medium flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 flex-none" aria-hidden="true" />
                <span>
                  Sem conexão — suas alterações serão salvas quando voltar. Dados de{" "}
                  {new Date(offlineSavedAt).toLocaleTimeString("pt-BR", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  .
                </span>
              </div>
            ) : null}

            {bannerError || data?.lastSyncError ? (
              <div className="rounded-[20px] bg-[#d93636]/10 border border-[#d93636]/30 text-[#ffb4ab] px-3.5 py-2.5 text-xs font-medium flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 flex-none" aria-hidden="true" />
                  <span className="truncate">{bannerError || data?.lastSyncError}</span>
                </div>
                {session.role === "admin" ? (
                  <button
                    type="button"
                    onClick={openSettings}
                    className="flex-none font-bold underline"
                  >
                    Configurar
                  </button>
                ) : null}
              </div>
            ) : null}

            {!loading && session.role === "admin" && !gmailConnected ? (
              <div className="nl-glass-card p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <BrandSparkleIcon className="w-10 h-10 rounded-xl flex-none" />
                  <div>
                    <h2 className="nl-headline text-[var(--nl-ink)]">
                      Conecte o Gmail para subir os dados ao vivo
                    </h2>
                    <p className="nl-body-sm text-[var(--nl-muted)] mt-1">
                      Autorize a conta <b>contact@northcleaningatl.com</b> com o Google
                      uma única vez. Assim que conectar, todas as limpezas, alertas,
                      Square, Venmo e reviews sobem automaticamente.
                    </p>
                  </div>
                </div>
                <a
                  href="/api/auth/google"
                  className="w-full min-h-[48px] rounded-full bg-white text-[#0a2e3c] font-bold text-sm flex items-center justify-center gap-2.5 shadow-md nl-press"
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
                    className="h-24 rounded-[20px] bg-[var(--nl-surface)] border border-[var(--nl-border)] animate-pulse"
                  />
                ))}
              </div>
            ) : data ? (
              <TabErrorBoundary
                resetKey={screen === "tabs" ? tab : screen}
                onReset={() => switchTab("agenda")}
              >
                <div
                  key={`${screen}-${screen === "tabs" ? tab : ""}`}
                  className={navDir === "back" ? "nl-screen-enter-back" : "nl-screen-enter"}
                >
                  {screen === "tabs" ? (
                    <>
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
                          onSelectDay={(dayKey) => setSelectedDay(dayKey)}
                          focusedKey={focusedBookingKey}
                        />
                      ) : null}

                      {tab === "semana" ? (
                        <WeekOverviewView
                          role={session.role}
                          selectedDay={selectedDay}
                          bookingsByKey={data.O}
                          events={data.EV}
                          teams={data.teams}
                          hiddenBookings={data.hiddenBookings}
                          nowMs={nowMs}
                          onSelectDay={(dayKey) => {
                            setSelectedDay(dayKey);
                            switchTab("agenda");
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
                          isAdmin={isAdmin}
                          onSendBroadcast={handleSendBroadcast}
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
                          focusedKey={focusedBookingKey}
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

                      {isAdmin && tab === "lead" ? (
                        <LeadsView
                          leads={data.LD}
                          focusedId={focusedLeadId}
                          onRefresh={() => fetchLive(false)}
                        />
                      ) : null}
                    </>
                  ) : screen === "settings" ? (
                    <SettingsView
                      onBack={goBack}
                      backLabel={tabLabels[tab]}
                      userEmail={session.email}
                      role={session.role}
                      gmailConnected={gmailConnected}
                      gmailEmail={data.gmailEmail}
                      lastSyncAt={data.lastSyncAt}
                      pushCaps={pushCaps}
                      recurring={data.recurring}
                      onEnablePush={handleEnablePush}
                      onTestPush={handleTestPush}
                      onTriggerFullSync={() => triggerSync(true)}
                      activity={data.activity || []}
                      storageMode={data.storageMode}
                      onDisconnectGmail={handleDisconnectGmail}
                      onSaveRecurring={handleSaveRecurring}
                      onOpenTeams={openTeams}
                      onLogout={handleLogout}
                    />
                  ) : (
                    <TeamsView
                      onBack={goBack}
                      bookingsByKey={data.O}
                      events={data.EV}
                      teams={data.teams}
                      onSaveTeams={handleSaveTeams}
                      nowMs={nowMs}
                    />
                  )}
                </div>
              </TabErrorBoundary>
            ) : null}
          </div>
        </main>

        {screen === "tabs" ? (
          <nav
            aria-label="Seções"
            onPointerDown={primeNavAudio}
            className="nl-bottom-nav relative flex-none z-40 w-full px-3 pt-1 pb-[max(10px,env(safe-area-inset-bottom))]"
          >
            <div
              data-tabs={isAdmin ? "6" : "3"}
              className={`mx-auto max-w-[358px] grid ${isAdmin ? "grid-cols-6" : "grid-cols-3"} gap-0.5 p-1.5 rounded-full border border-[#1d6480]/55 bg-[#0a2e3c]/85 backdrop-blur-2xl shadow-[0_14px_34px_rgba(0,10,16,0.6),inset_0_1px_0_rgba(255,255,255,0.18)]`}
            >
              {(isAdmin
                ? ([
                    { id: "agenda", label: "Agenda", Icon: CalendarDays, badge: 0 },
                    { id: "semana", label: "Semana", Icon: CalendarRange, badge: 0 },
                    { id: "alertas", label: "Alertas", Icon: Bell, badge: alertBadgeCount },
                    { id: "pag", label: "Caixa", Icon: Banknote, badge: payBadgeCount },
                    { id: "rev", label: "Qualidade", Icon: BadgeCheck, badge: 0 },
                    { id: "lead", label: "Leads", Icon: UserPlus, badge: pendingLeadBadge },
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
                      switchTab(id);
                      mainScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className={`nl-tab-button relative min-h-[48px] py-1.5 px-1 flex flex-col items-center justify-center gap-0.5 rounded-full border nl-label nl-tap-sm transition-colors ${
                      active
                        ? "bg-[#0ec0e0]/20 text-[#46d3ec] border-[#0ec0e0]/35"
                        : "text-[#9bb8c4] border-transparent"
                    }`}
                  >
                    <div
                      className={`relative transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        active ? "scale-105" : "scale-100"
                      }`}
                    >
                      <Icon className="w-5 h-5" aria-hidden="true" />
                      {badge > 0 ? (
                        <span className="absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#d93636] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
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
        ) : null}

        <NotificationCenter
          open={notifOpen}
          items={notificationItems}
          seenIds={seenNotifs}
          onClose={() => setNotifOpen(false)}
          onOpen={openNotification}
          onMarkAllSeen={markAllNotifsSeen}
        />
        <GlobalSearch
          open={searchOpen}
          bookings={
            data
              ? Object.values(data.O).map((o) => ({
                  key: o.k,
                  id: o.id,
                  cu: o.cu || `Booking #${o.id}`,
                  day: o.day,
                  cleaners: (o.pr || []).join(", "),
                }))
              : []
          }
          leads={
            data
              ? (data.LD || []).map((l) => ({
                  id: l.id,
                  cu: l.cu,
                  who: l.who,
                  ph: l.ph,
                }))
              : []
          }
          alerts={
            data
              ? [...data.AL]
                  .sort((a, b) => b.t - a.t)
                  .slice(0, 120)
                  .map((a) => ({
                    id: a.id,
                    title: a.cu || ALERT_KIND_META[a.k]?.label || "Alerta",
                    detail: a.d || "",
                  }))
              : []
          }
          onClose={() => setSearchOpen(false)}
          onPickBooking={(key, day) => {
            setSearchOpen(false);
            setSelectedDay(day);
            setFocusedBookingKey(key);
            switchTab("agenda");
          }}
          onPickLead={(id) => {
            setSearchOpen(false);
            setFocusedLeadId(id);
            switchTab(isAdmin ? "lead" : "alertas");
          }}
          onPickAlert={() => {
            setSearchOpen(false);
            switchTab("alertas");
          }}
        />
      </div>
    </div>
  );
}
