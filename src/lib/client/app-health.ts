const ERRORS_KEY = "nl_health_errors";
const PERF_KEY = "nl_perf";

export interface ClientErrorEntry {
  message: string;
  at: number;
}

export interface PerfEntry {
  key: string;
  ms: number;
  at: number;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or unavailable */
  }
}

export function recordClientError(message: string): void {
  if (typeof window === "undefined") return;
  const errors = readJson<ClientErrorEntry[]>(ERRORS_KEY, []);
  errors.push({ message: String(message).slice(0, 240), at: Date.now() });
  writeJson(ERRORS_KEY, errors.slice(-30));
}

export function getClientErrors(limit = 8): ClientErrorEntry[] {
  if (typeof window === "undefined") return [];
  return readJson<ClientErrorEntry[]>(ERRORS_KEY, []).slice(-limit).reverse();
}

export function clearClientErrors(): void {
  try {
    window.localStorage.removeItem(ERRORS_KEY);
  } catch {
    /* ignore */
  }
}

export function recordPerf(key: string, ms: number): void {
  if (typeof window === "undefined" || !Number.isFinite(ms) || ms < 0) return;
  const perf = readJson<PerfEntry[]>(PERF_KEY, []);
  perf.push({ key, ms: Math.round(ms), at: Date.now() });
  writeJson(PERF_KEY, perf.slice(-40));
}

export function getPerf(): PerfEntry[] {
  if (typeof window === "undefined") return [];
  return readJson<PerfEntry[]>(PERF_KEY, []).slice().reverse();
}

export function installClientErrorCapture(): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onError = (event: ErrorEvent) => {
    recordClientError(event.message || "Erro inesperado");
  };
  const onUnhandled = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    recordClientError(
      reason instanceof Error ? reason.message : "Promessa rejeitada",
    );
  };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onUnhandled);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onUnhandled);
  };
}
