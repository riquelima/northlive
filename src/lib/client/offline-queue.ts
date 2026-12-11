"use client";

const DB_NAME = "north-live-offline";
const STORE = "ops";
const LS_FALLBACK_KEY = "nl_offline_queue";

export interface QueuedOperation {
  id: string;
  url: string;
  body: unknown;
  label: string;
  queuedAt: number;
}

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") {
      resolve(null);
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

function readLocalFallback(): QueuedOperation[] {
  try {
    const raw = window.localStorage.getItem(LS_FALLBACK_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as QueuedOperation[]) : [];
  } catch {
    return [];
  }
}

async function idbGetAll(): Promise<QueuedOperation[] | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result as QueuedOperation[]);
    req.onerror = () => resolve(null);
  });
}

async function idbPut(op: QueuedOperation): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(op);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
  });
}

async function idbDelete(ids: string[]): Promise<void> {
  const db = await openDb();
  if (!db || !ids.length) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    for (const id of ids) store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function queuedOperations(): Promise<QueuedOperation[]> {
  if (typeof window === "undefined") return [];
  const fromIdb = await idbGetAll();
  if (fromIdb) {
    // Migrate anything queued by the older localStorage version.
    const legacy = readLocalFallback().filter(
      (op) => !fromIdb.some((existing) => existing.id === op.id),
    );
    for (const op of legacy) await idbPut(op);
    if (legacy.length) {
      try {
        window.localStorage.removeItem(LS_FALLBACK_KEY);
      } catch {
        /* ignore */
      }
    }
    return [...fromIdb, ...legacy].sort((a, b) => a.queuedAt - b.queuedAt);
  }
  return readLocalFallback();
}

export async function enqueueOperation(
  op: Omit<QueuedOperation, "id" | "queuedAt">,
): Promise<QueuedOperation> {
  const entry: QueuedOperation = {
    ...op,
    id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    queuedAt: Date.now(),
  };
  const stored = await idbPut(entry);
  if (!stored) {
    // IndexedDB unavailable (private mode): fall back to localStorage.
    try {
      const queue = [...readLocalFallback(), entry].slice(-50);
      window.localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(queue));
    } catch {
      /* ignore */
    }
  }
  return entry;
}

/** Replays queued POSTs in order. Returns how many were sent. */
export async function flushOperationQueue(): Promise<number> {
  if (typeof window === "undefined" || !navigator.onLine) return 0;
  const queue = await queuedOperations();
  if (!queue.length) return 0;
  let sent = 0;
  const sentIds: string[] = [];
  for (const op of queue) {
    try {
      const res = await fetch(op.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(op.body),
        cache: "no-store",
      });
      if (res.ok) {
        sent++;
        sentIds.push(op.id);
      }
    } catch {
      /* keep queued */
    }
  }
  if (sentIds.length) {
    await idbDelete(sentIds);
    // Clean the fallback mirror too, so counts stay consistent.
    try {
      const rest = readLocalFallback().filter((o) => !sentIds.includes(o.id));
      window.localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(rest));
    } catch {
      /* ignore */
    }
  }
  return sent;
}
