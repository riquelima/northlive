"use client";

/**
 * Detects a new deployment: a waiting service worker, or a different
 * /api/version than the one this session started with. When the app is in
 * the background the page reloads on its own; otherwise the caller shows
 * the update banner.
 */
export function initPwaUpdates(onAvailable: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  let stopped = false;
  let timer: number | undefined;
  let knownVersion: string | null = null;

  const notify = () => {
    if (stopped) return;
    if (document.visibilityState === "hidden") {
      window.location.reload();
      return;
    }
    onAvailable();
  };

  const checkVersion = async () => {
    try {
      const res = await fetch("/api/version", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { version?: string };
      const version = json.version || "";
      if (!version) return;
      const stored = window.sessionStorage.getItem("nl_app_version");
      if (!stored) {
        window.sessionStorage.setItem("nl_app_version", version);
        knownVersion = version;
        return;
      }
      if (stored !== version && knownVersion !== version) {
        knownVersion = version;
        notify();
      }
    } catch {
      /* offline: keep the current session */
    }
  };

  const watchRegistration = async () => {
    if (!("serviceWorker" in navigator)) return;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) return;
      if (reg.waiting) notify();
      reg.addEventListener("updatefound", () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          if (installing.state === "installed" && reg.waiting) notify();
        });
      });
    } catch {
      /* ignore */
    }
  };

  void watchRegistration();
  void checkVersion();
  timer = window.setInterval(() => void checkVersion(), 5 * 60_000);
  const onVisible = () => {
    if (document.visibilityState === "visible") void checkVersion();
  };
  document.addEventListener("visibilitychange", onVisible);

  return () => {
    stopped = true;
    if (timer) window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

export async function applyPwaUpdate(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    await reg?.waiting?.postMessage({ type: "SKIP_WAITING" });
  } catch {
    /* ignore */
  }
  window.location.reload();
}
