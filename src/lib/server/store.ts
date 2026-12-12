import fs from "node:fs/promises";
import path from "node:path";
import { DEFAULT_RECURRING_RULES } from "@/lib/north-live/schedule-engine";
import type {
  ManagedUser,
  NorthLivePersistedState,
  PushSubscriptionRecord,
} from "@/lib/north-live/types";
import { emitRealtimeEvent } from "./realtime";

export interface OAuthTokenRecord {
  email: string | null;
  clientId: string;
  refreshToken: string;
  accessToken: string | null;
  expiresAt: number | null;
  scope: string | null;
  updatedAt: number;
}

interface LocalDiskPayload {
  state: NorthLivePersistedState;
  oauthTokens: OAuthTokenRecord | null;
  pushSubscriptions?: Record<string, PushSubscriptionRecord>;
  users?: Record<string, ManagedUser>;
}

const DATA_DIR =
  process.env.VERCEL === "1"
    ? path.join("/tmp", "north-live-data")
    : path.join(process.cwd(), ".data");
const DATA_FILE = path.join(DATA_DIR, "north-live.json");

export function createInitialState(): NorthLivePersistedState {
  return {
    gmailConnected: Boolean(process.env.GOOGLE_REFRESH_TOKEN),
    gmailEmail: null,
    lastSyncAt: null,
    lastFullSyncAt: null,
    lastSyncStatus: "idle",
    lastSyncError: null,
    messages: {},
    teams: {},
    recurring: [...DEFAULT_RECURRING_RULES],
    paidManual: {},
    hiddenBookings: {},
    confirmations: {},
    commissionPct: 50,
    activity: [],
  };
}

let writeQueue: Promise<unknown> = Promise.resolve();

function enqueueLocked<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(fn, fn);
  writeQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return { url: url.replace(/\/+$/, ""), key };
}

export function buildSupabaseHeaders(
  key: string,
  extraHeaders?: HeadersInit,
): Record<string, string> {
  const isLegacyJwt = key.startsWith("eyJ");
  const normalizedExtra =
    extraHeaders instanceof Headers
      ? Object.fromEntries(extraHeaders.entries())
      : Array.isArray(extraHeaders)
        ? Object.fromEntries(extraHeaders)
        : (extraHeaders as Record<string, string> | undefined);

  return {
    apikey: key,
    ...(isLegacyJwt ? { Authorization: `Bearer ${key}` } : {}),
    "Content-Type": "application/json",
    ...(normalizedExtra || {}),
  };
}

async function supabaseFetch<T>(
  cfg: { url: string; key: string },
  endpoint: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${cfg.url}/rest/v1/${endpoint}`, {
    ...init,
    headers: buildSupabaseHeaders(cfg.key, init.headers),
    signal: init.signal ?? AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Supabase error (${res.status}): ${errText}`);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

async function readDisk(): Promise<LocalDiskPayload> {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<LocalDiskPayload>;
    return {
      state: { ...createInitialState(), ...(parsed.state || {}) },
      oauthTokens: parsed.oauthTokens || null,
      pushSubscriptions: parsed.pushSubscriptions || {},
      users: parsed.users || {},
    };
  } catch {
    return {
      state: createInitialState(),
      oauthTokens: null,
      pushSubscriptions: {},
      users: {},
    };
  }
}

async function writeDisk(payload: LocalDiskPayload): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmpFile = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(payload, null, 2), "utf8");
  await fs.rename(tmpFile, DATA_FILE);
}

async function readSupabaseStateRow(supa: {
  url: string;
  key: string;
}): Promise<NorthLivePersistedState | null> {
  const rows = await supabaseFetch<Array<Record<string, unknown>>>(
    supa,
    "nl_state?id=eq.default&limit=1",
  );
  const row = rows?.[0];
  if (!row) return null;
  return {
    gmailConnected: Boolean(row.gmail_connected),
    gmailEmail: (row.gmail_email as string | null) ?? null,
    lastSyncAt: row.last_sync_at ? Date.parse(String(row.last_sync_at)) : null,
    lastFullSyncAt: row.last_full_sync_at
      ? Date.parse(String(row.last_full_sync_at))
      : null,
    lastSyncStatus:
      (row.last_sync_status as NorthLivePersistedState["lastSyncStatus"]) || "idle",
    lastSyncError: (row.last_sync_error as string | null) ?? null,
    updatedAt: row.updated_at ? Date.parse(String(row.updated_at)) : undefined,
    messages: (row.messages as NorthLivePersistedState["messages"]) || {},
    teams: (row.teams as NorthLivePersistedState["teams"]) || {},
    recurring: Array.isArray(row.recurring)
      ? (row.recurring as NorthLivePersistedState["recurring"])
      : [...DEFAULT_RECURRING_RULES],
    paidManual: (row.paid_manual as NorthLivePersistedState["paidManual"]) || {},
    hiddenBookings:
      (row.hidden_bookings as NorthLivePersistedState["hiddenBookings"]) || {},
    confirmations:
      (row.confirmations as NorthLivePersistedState["confirmations"]) || {},
    commissionPct:
      typeof row.commission_pct === "number" ? row.commission_pct : undefined,
    activity: Array.isArray(row.activity)
      ? (row.activity as NorthLivePersistedState["activity"])
      : [],
  };
}

async function writeSupabaseStateRow(
  supa: { url: string; key: string },
  finalState: NorthLivePersistedState,
): Promise<void> {
  await supabaseFetch(supa, "nl_state", {
    method: "POST",
    headers: {
      Prefer: "resolution=merge-duplicates",
    },
    body: JSON.stringify({
      id: "default",
      gmail_connected: finalState.gmailConnected,
      gmail_email: finalState.gmailEmail,
      last_sync_at: finalState.lastSyncAt
        ? new Date(finalState.lastSyncAt).toISOString()
        : null,
      last_full_sync_at: finalState.lastFullSyncAt
        ? new Date(finalState.lastFullSyncAt).toISOString()
        : null,
      last_sync_status: finalState.lastSyncStatus,
      last_sync_error: finalState.lastSyncError,
      messages: finalState.messages,
      teams: finalState.teams,
      recurring: finalState.recurring,
      paid_manual: finalState.paidManual,
      hidden_bookings: finalState.hiddenBookings,
      confirmations: finalState.confirmations,
      commission_pct: finalState.commissionPct ?? 50,
      activity: finalState.activity || [],
      updated_at: new Date().toISOString(),
    }),
  });
}

export async function loadState(): Promise<NorthLivePersistedState> {
  const supa = getSupabaseConfig();
  if (supa) {
    const existing = await readSupabaseStateRow(supa);
    if (existing) return existing;

    return enqueueLocked(async () => {
      const doubleChecked = await readSupabaseStateRow(supa);
      if (doubleChecked) return doubleChecked;
      const initial = createInitialState();
      await writeSupabaseStateRow(supa, initial);
      return initial;
    });
  }

  const disk = await readDisk();
  return disk.state;
}

export async function saveState(
  updater: (current: NorthLivePersistedState) => NorthLivePersistedState,
): Promise<NorthLivePersistedState> {
  return enqueueLocked(async () => {
    const supa = getSupabaseConfig();
    const current = supa
      ? ((await readSupabaseStateRow(supa)) ?? createInitialState())
      : (await readDisk()).state;
    const updated = updater(current);
    const cutoff = Date.now() - 50 * 86_400_000;
    const prunedMessages: NorthLivePersistedState["messages"] = {};
    for (const [id, msg] of Object.entries(updated.messages)) {
      if (msg && msg.t >= cutoff) {
        prunedMessages[id] = msg;
      }
    }
    const finalState: NorthLivePersistedState = {
      ...updated,
      messages: prunedMessages,
      updatedAt: Date.now(),
    };

    if (supa) {
      await writeSupabaseStateRow(supa, finalState);
      await supabaseFetch(supa, "nl_sync_events", {
        method: "POST",
        body: JSON.stringify({
          id: `sync-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          revision: Date.now(),
          event_type: "state_updated",
          summary: finalState.lastSyncStatus,
          updated_at: new Date().toISOString(),
        }),
      }).catch(() => undefined);
      if (finalState.lastSyncStatus !== "syncing") {
        emitRealtimeEvent("state_updated", finalState.lastSyncStatus);
      }
      return finalState;
    }

    const disk = await readDisk();
    await writeDisk({ ...disk, state: finalState });
    if (finalState.lastSyncStatus !== "syncing") {
      emitRealtimeEvent("state_updated", finalState.lastSyncStatus);
    }
    return finalState;
  });
}

/** Appends an audit entry, capped so the state row stays small. */
export function withActivity(
  state: NorthLivePersistedState,
  actor: string,
  action: string,
  detail: string,
): NorthLivePersistedState {
  const entry = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    at: Date.now(),
    actor,
    action,
    detail: detail.slice(0, 200),
  };
  return {
    ...state,
    activity: [...(state.activity || []), entry].slice(-200),
  };
}

export async function loadOAuthTokens(): Promise<OAuthTokenRecord | null> {
  const supa = getSupabaseConfig();
  if (supa) {
    const rows = await supabaseFetch<Array<Record<string, unknown>>>(
      supa,
      "nl_oauth_tokens?id=eq.gmail_primary&limit=1",
    );
    const row = rows?.[0];
    if (row && row.refresh_token) {
      return {
        email: (row.email as string | null) ?? null,
        clientId: String(row.client_id || ""),
        refreshToken: String(row.refresh_token),
        accessToken: (row.access_token as string | null) ?? null,
        expiresAt: row.expires_at ? Number(row.expires_at) : null,
        scope: (row.scope as string | null) ?? null,
        updatedAt: row.updated_at ? Date.parse(String(row.updated_at)) : Date.now(),
      };
    }
  } else {
    const disk = await readDisk();
    if (disk.oauthTokens?.refreshToken) {
      return disk.oauthTokens;
    }
  }

  const envRefresh = process.env.GOOGLE_REFRESH_TOKEN?.trim();
  const envClientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (envRefresh && envClientId) {
    return {
      email: null,
      clientId: envClientId,
      refreshToken: envRefresh,
      accessToken: null,
      expiresAt: null,
      scope: "https://www.googleapis.com/auth/gmail.readonly",
      updatedAt: Date.now(),
    };
  }

  return null;
}

export async function saveOAuthTokens(record: OAuthTokenRecord): Promise<void> {
  return enqueueLocked(async () => {
    const supa = getSupabaseConfig();
    if (supa) {
      await supabaseFetch(supa, "nl_oauth_tokens", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify({
          id: "gmail_primary",
          provider: "google",
          email: record.email,
          client_id: record.clientId,
          refresh_token: record.refreshToken,
          access_token: record.accessToken,
          expires_at: record.expiresAt,
          scope: record.scope,
          updated_at: new Date(record.updatedAt).toISOString(),
        }),
      });
      return;
    }

    const disk = await readDisk();
    await writeDisk({ ...disk, oauthTokens: record });
  });
}

export async function clearOAuthTokens(): Promise<void> {
  return enqueueLocked(async () => {
    const supa = getSupabaseConfig();
    if (supa) {
      await supabaseFetch(supa, "nl_oauth_tokens?id=eq.gmail_primary", {
        method: "DELETE",
      });
    } else {
      const disk = await readDisk();
      await writeDisk({ ...disk, oauthTokens: null });
    }
  });
}

export async function loadPushSubscriptions(): Promise<PushSubscriptionRecord[]> {
  const supa = getSupabaseConfig();
  if (supa) {
    const rows = await supabaseFetch<Array<Record<string, unknown>>>(
      supa,
      "nl_push_subscriptions?select=*",
    );
    return (rows || []).map((r) => ({
      endpoint: String(r.endpoint),
      subscription: r.subscription as PushSubscriptionRecord["subscription"],
      userEmail: String(r.user_email || ""),
      userRole: (r.user_role === "admin" ? "admin" : "team") as "admin" | "team",
      userAgent: r.user_agent ? String(r.user_agent) : undefined,
      updatedAt: r.updated_at ? Date.parse(String(r.updated_at)) : Date.now(),
    }));
  }

  const disk = await readDisk();
  return Object.values(disk.pushSubscriptions || {});
}

export async function savePushSubscription(
  record: PushSubscriptionRecord,
): Promise<void> {
  return enqueueLocked(async () => {
    const supa = getSupabaseConfig();
    if (supa) {
      await supabaseFetch(supa, "nl_push_subscriptions", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify({
          endpoint: record.endpoint,
          subscription: record.subscription,
          user_email: record.userEmail,
          user_role: record.userRole,
          user_agent: record.userAgent || null,
          updated_at: new Date(record.updatedAt).toISOString(),
        }),
      });
      return;
    }

    const disk = await readDisk();
    const nextSubs = { ...(disk.pushSubscriptions || {}), [record.endpoint]: record };
    await writeDisk({ ...disk, pushSubscriptions: nextSubs });
  });
}

export async function deletePushSubscription(endpoint: string): Promise<void> {
  return enqueueLocked(async () => {
    const supa = getSupabaseConfig();
    if (supa) {
      await supabaseFetch(
        supa,
        `nl_push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`,
        { method: "DELETE" },
      );
      return;
    }

    const disk = await readDisk();
    const nextSubs = { ...(disk.pushSubscriptions || {}) };
    delete nextSubs[endpoint];
    await writeDisk({ ...disk, pushSubscriptions: nextSubs });
  });
}

export async function loadManagedUsers(): Promise<ManagedUser[]> {
  const supa = getSupabaseConfig();
  if (supa) {
    const rows = await supabaseFetch<Array<Record<string, unknown>>>(
      supa,
      "nl_users?select=*&order=created_at.asc",
    );
    return (rows || []).map((r) => ({
      email: String(r.email || "").toLowerCase(),
      passwordHash: String(r.password_hash || ""),
      role: r.role === "admin" ? "admin" : "team",
      createdAt: r.created_at ? Date.parse(String(r.created_at)) : Date.now(),
    }));
  }

  const disk = await readDisk();
  return Object.values(disk.users || {}).sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveManagedUser(user: ManagedUser): Promise<void> {
  return enqueueLocked(async () => {
    const supa = getSupabaseConfig();
    if (supa) {
      await supabaseFetch(supa, "nl_users", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify({
          email: user.email,
          password_hash: user.passwordHash,
          role: user.role,
          created_at: new Date(user.createdAt).toISOString(),
        }),
      });
      return;
    }

    const disk = await readDisk();
    await writeDisk({
      ...disk,
      users: { ...(disk.users || {}), [user.email]: user },
    });
  });
}

export async function deleteManagedUser(email: string): Promise<void> {
  return enqueueLocked(async () => {
    const supa = getSupabaseConfig();
    if (supa) {
      await supabaseFetch(
        supa,
        `nl_users?email=eq.${encodeURIComponent(email)}`,
        { method: "DELETE" },
      );
      return;
    }

    const disk = await readDisk();
    const users = { ...(disk.users || {}) };
    delete users[email];
    await writeDisk({ ...disk, users });
  });
}
