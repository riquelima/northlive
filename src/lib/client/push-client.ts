"use client";

export interface PushClientCapabilities {
  supported: boolean;
  isIos: boolean;
  isStandalone: boolean;
  permission: NotificationPermission | "unsupported";
}

export function detectPushCapabilities(): PushClientCapabilities {
  if (typeof window === "undefined") {
    return {
      supported: false,
      isIos: false,
      isStandalone: false,
      permission: "unsupported",
    };
  }

  const ua = window.navigator.userAgent || "";
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);
  const navWithStandalone = window.navigator as Navigator & { standalone?: boolean };
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    navWithStandalone.standalone === true;

  const hasNotification = typeof Notification !== "undefined";
  const hasSw = "serviceWorker" in window.navigator;
  const hasPush = "PushManager" in window;

  return {
    supported: hasNotification && hasSw && hasPush,
    isIos,
    isStandalone,
    permission: hasNotification ? Notification.permission : "unsupported",
  };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

async function resolveVapidPublicKey(): Promise<string> {
  const fromEnv = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "").trim();
  if (fromEnv) return fromEnv;
  try {
    const res = await fetch("/api/push/vapid", { cache: "no-store" });
    if (!res.ok) return "";
    const json = (await res.json()) as { publicKey?: string };
    return (json.publicKey || "").trim();
  } catch {
    return "";
  }
}

function subscriptionUsesKey(
  sub: PushSubscription,
  publicKey: string,
): boolean {
  const current = sub.options?.applicationServerKey;
  // Some browsers do not expose the key; never churn a working subscription.
  if (!current) return true;
  const actual = new Uint8Array(current);
  const expected = urlBase64ToUint8Array(publicKey);
  if (actual.length !== expected.length) return false;
  for (let i = 0; i < actual.length; i++) {
    if (actual[i] !== expected[i]) return false;
  }
  return true;
}

async function getOrCreateSubscription(
  reg: ServiceWorkerRegistration,
  publicKey: string,
  forceNew = false,
): Promise<PushSubscription | null> {
  if (!publicKey || !("pushManager" in reg)) return null;
  let sub = await reg.pushManager.getSubscription();
  if (sub && (forceNew || !subscriptionUsesKey(sub, publicKey))) {
    // A forced re-arm or a changed VAPID key makes the old endpoint useless.
    await sub.unsubscribe().catch(() => undefined);
    sub = null;
  }
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }
  return sub;
}

export async function ensureServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  try {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    return reg;
  } catch {
    return null;
  }
}

export async function enablePushNotifications(forceNew = false): Promise<{
  ok: boolean;
  permission: NotificationPermission;
  error?: string;
}> {
  if (typeof Notification === "undefined") {
    return { ok: false, permission: "denied", error: "Notificações não suportadas neste navegador." };
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return {
      ok: false,
      permission,
      error:
        permission === "denied"
          ? "Permissão bloqueada. Ative em Ajustes → Notificações → North Live."
          : "Permissão não concedida.",
    };
  }

  const reg = await ensureServiceWorkerRegistration();
  if (!reg) {
    return { ok: true, permission };
  }

  const readyReg = await navigator.serviceWorker.ready;
  const publicKey = await resolveVapidPublicKey();
  const sub = await getOrCreateSubscription(readyReg, publicKey, forceNew);
  if (sub) {
    await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscription: sub.toJSON() }),
    });
  }

  // Fire an immediate test/welcome notification so the user verifies iOS delivery
  await fetch("/api/push/test", { method: "POST" }).catch(() => undefined);

  return { ok: true, permission };
}

export async function syncExistingPushSubscription(): Promise<void> {
  if (
    typeof window === "undefined" ||
    typeof Notification === "undefined" ||
    Notification.permission !== "granted" ||
    !("serviceWorker" in navigator)
  ) {
    return;
  }

  try {
    const reg = await ensureServiceWorkerRegistration();
    if (!reg) return;
    const readyReg = await navigator.serviceWorker.ready;
    const publicKey = await resolveVapidPublicKey();
    const sub = await getOrCreateSubscription(readyReg, publicKey);
    if (sub) {
      await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });
    }
  } catch {
    /* silent sync */
  }
}

export async function showForegroundBrowserNotification(params: {
  title: string;
  body: string;
  url: string;
  tag: string;
}): Promise<void> {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") {
    return;
  }
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(params.title, {
        body: params.body,
        icon: "/brand/icon-192.png",
        badge: "/brand/icon-192.png",
        tag: params.tag,
        data: { url: params.url },
      });
      return;
    }
    new Notification(params.title, {
      body: params.body,
      icon: "/brand/icon-192.png",
      tag: params.tag,
    });
  } catch {
    /* ignore in restricted browser contexts */
  }
}

export function syncAppBadge(count: number): void {
  if (typeof navigator === "undefined") return;
  const nav = navigator as Navigator & {
    setAppBadge?: (contents?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (count > 0 && typeof nav.setAppBadge === "function") {
      void nav.setAppBadge(count).catch(() => undefined);
    } else if (typeof nav.clearAppBadge === "function") {
      void nav.clearAppBadge().catch(() => undefined);
    } else if (typeof nav.setAppBadge === "function") {
      void nav.setAppBadge(0).catch(() => undefined);
    }
  } catch {
    /* ignore in unsupported contexts */
  }
}

export async function closeAlertNotifications(
  alertId: string,
  clearAll = false,
): Promise<void> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg || typeof reg.getNotifications !== "function") return;
    const notifications = await reg.getNotifications();
    for (const n of notifications) {
      if (clearAll || n.tag === alertId || n.tag === `nl-fg-${alertId}`) {
        n.close();
      }
    }
  } catch {
    /* ignore */
  }
}
