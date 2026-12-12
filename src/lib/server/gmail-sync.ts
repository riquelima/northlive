import {
  PARSER_VERSION,
  STATUS_EVENT_KINDS,
  parseMessage,
} from "@/lib/north-live/email-parser";
import { buildSchedule } from "@/lib/north-live/schedule-engine";
import { addDays, etParts, gmailQueryDate } from "@/lib/north-live/time";
import type { NorthLivePersistedState, ParsedMessage } from "@/lib/north-live/types";
import { extractGmailMessageContent, type GmailApiMessageResource } from "./gmail-mime";
import {
  buildPushPayloadsForNewMessages,
  dispatchPushNotifications,
} from "./push";
import { emitRealtimeEvent } from "./realtime";
import {
  clearOAuthTokens,
  loadOAuthTokens,
  loadState,
  saveOAuthTokens,
  saveState,
  type OAuthTokenRecord,
} from "./store";

const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/userinfo.email",
].join(" ");

const BASE_QUERY =
  '(from:contact@northcleaningatl.com OR from:bookingkoala.com) "Hi North Cleaning ATL"';

const PAYMENT_QUERY =
  '(from:aninha_448@hotmail.com OR from:venmo@venmo.com OR from:squareup.com OR from:square.com OR from:inform.bill.com) subject:("payment received from" OR "paid you" OR "to your Venmo account" OR "Square has sent you" OR "refund for" OR "sent you a payment" OR "sent you $")';

const LEADS_AND_REVIEWS_QUERY =
  '(from:businessprofile-noreply@google.com OR subject:"fez uma avaliação")';

export function getGoogleOAuthConfig(origin?: string): {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  configured: boolean;
} {
  const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
  const envRedirect = (process.env.GOOGLE_REDIRECT_URI || "").trim();
  const baseOrigin = (origin || "http://localhost:3000").replace(/\/+$/, "");
  const redirectUri = envRedirect || `${baseOrigin}/api/auth/google/callback`;

  return {
    clientId,
    clientSecret,
    redirectUri,
    configured: Boolean(clientId && clientSecret),
  };
}

export function buildGoogleOAuthUrl(params: {
  origin: string;
  state: string;
}): string {
  const cfg = getGoogleOAuthConfig(params.origin);
  if (!cfg.configured) {
    throw new Error("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET não configurados.");
  }

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("redirect_uri", cfg.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GMAIL_SCOPES);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", params.state);
  return url.toString();
}

interface TokenEndpointResponse {
  access_token: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

async function fetchGmailProfileEmail(accessToken: string): Promise<string | null> {
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { emailAddress?: string };
  return data.emailAddress || null;
}

export async function exchangeGoogleCode(params: {
  code: string;
  origin: string;
}): Promise<OAuthTokenRecord> {
  const cfg = getGoogleOAuthConfig(params.origin);
  if (!cfg.configured) {
    throw new Error("Google OAuth Client ID/Secret não configurado.");
  }

  const body = new URLSearchParams({
    code: params.code,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    redirect_uri: cfg.redirectUri,
    grant_type: "authorization_code",
  });

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });
  const tokenJson = (await tokenRes.json()) as TokenEndpointResponse;
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(
      tokenJson.error_description || tokenJson.error || "Falha ao autenticar no Google.",
    );
  }

  const existing = await loadOAuthTokens();
  const refreshToken = tokenJson.refresh_token || existing?.refreshToken;
  if (!refreshToken) {
    throw new Error(
      "Google não retornou refresh_token. Remova a autorização antiga em myaccount.google.com/permissions e tente novamente.",
    );
  }

  const email =
    (await fetchGmailProfileEmail(tokenJson.access_token)) || existing?.email || null;
  const record: OAuthTokenRecord = {
    email,
    clientId: cfg.clientId,
    refreshToken,
    accessToken: tokenJson.access_token,
    expiresAt: Date.now() + (tokenJson.expires_in ?? 3600) * 1000,
    scope: tokenJson.scope || GMAIL_SCOPES,
    updatedAt: Date.now(),
  };

  await saveOAuthTokens(record);
  await saveState((cur) => ({
    ...cur,
    gmailConnected: true,
    gmailEmail: email,
    lastSyncError: null,
  }));

  return record;
}

export async function saveManualRefreshToken(refreshTokenInput: string): Promise<OAuthTokenRecord> {
  const refreshToken = refreshTokenInput.trim();
  if (!refreshToken) {
    throw new Error("Informe um refresh_token válido.");
  }
  const cfg = getGoogleOAuthConfig();
  if (!cfg.configured) {
    throw new Error("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET não configurados.");
  }

  const body = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });
  const json = (await res.json()) as TokenEndpointResponse;
  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error_description || json.error || "Refresh token inválido ou revogado.",
    );
  }

  const email = await fetchGmailProfileEmail(json.access_token);
  const record: OAuthTokenRecord = {
    email,
    clientId: cfg.clientId,
    refreshToken,
    accessToken: json.access_token,
    expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000,
    scope: json.scope || GMAIL_SCOPES,
    updatedAt: Date.now(),
  };
  await saveOAuthTokens(record);
  await saveState((cur) => ({
    ...cur,
    gmailConnected: true,
    gmailEmail: email,
    lastSyncError: null,
  }));
  return record;
}

export async function disconnectGmail(): Promise<void> {
  await clearOAuthTokens();
  await saveState((cur) => ({
    ...cur,
    gmailConnected: false,
    gmailEmail: null,
    lastSyncStatus: "idle",
    lastSyncError: null,
  }));
}

async function getValidAccessToken(): Promise<{
  accessToken: string;
  email: string | null;
} | null> {
  const record = await loadOAuthTokens();
  if (!record?.refreshToken) return null;

  if (
    record.accessToken &&
    record.expiresAt &&
    record.expiresAt - Date.now() > 60_000
  ) {
    return { accessToken: record.accessToken, email: record.email };
  }

  const cfg = getGoogleOAuthConfig();
  if (!cfg.configured) return null;

  const body = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    refresh_token: record.refreshToken,
    grant_type: "refresh_token",
  });

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });

  const json = (await res.json()) as TokenEndpointResponse;
  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error_description || json.error || "Falha ao renovar token do Gmail.",
    );
  }

  const email = record.email || (await fetchGmailProfileEmail(json.access_token));
  await saveOAuthTokens({
    ...record,
    email,
    accessToken: json.access_token,
    expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000,
    updatedAt: Date.now(),
  });

  return { accessToken: json.access_token, email };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function isGmailRateLimit(status: number, body: string): boolean {
  if (status === 429) return true;
  if (status !== 403) return false;
  return /quota|rateLimitExceeded|userRateLimitExceeded|Total Query Cost/i.test(body);
}

const MAX_FETCH_PER_SYNC = 45;
const CHECKPOINT_EVERY = 15;

async function gmailFetchJson<T>(
  url: string,
  accessToken: string,
  label: string,
): Promise<T> {
  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (res.ok) {
      return (await res.json()) as T;
    }

    const errText = await res.text();
    if (attempt < maxAttempts && isGmailRateLimit(res.status, errText)) {
      await sleep(2000 + Math.floor(Math.random() * 400));
      continue;
    }
    throw new Error(`Gmail API ${label} (${res.status}): ${errText.slice(0, 180)}`);
  }
  throw new Error(`Gmail API ${label}: limite de tentativas atingido.`);
}

async function gmailListMessageIds(
  accessToken: string,
  query: string,
  maxPages = 2,
): Promise<string[]> {
  const ids: string[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < maxPages; page++) {
    const url = new URL("https://gmail.googleapis.com/gmail/v1/users/me/messages");
    url.searchParams.set("q", query);
    url.searchParams.set("maxResults", maxPages === 1 ? "250" : "500");
    if (pageToken) url.searchParams.set("pageToken", pageToken);

    const json = await gmailFetchJson<{
      messages?: Array<{ id: string }>;
      nextPageToken?: string;
    }>(url.toString(), accessToken, "list");

    for (const m of json.messages || []) {
      ids.push(m.id);
    }
    if (!json.nextPageToken) break;
    pageToken = json.nextPageToken;
    await sleep(150);
  }

  return ids;
}

async function gmailGetMessageFull(
  accessToken: string,
  id: string,
): Promise<GmailApiMessageResource> {
  const url = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=full`;
  return gmailFetchJson<GmailApiMessageResource>(url, accessToken, "get");
}

function buildSyncQueries(full: boolean, nowMs: number): Array<{ q: string; maxPages: number }> {
  const today = etParts(nowMs);
  if (!full) {
    const afterRecent = gmailQueryDate(addDays(today, -2));
    const afterWeek = gmailQueryDate(addDays(today, -7));
    return [
      { q: `${BASE_QUERY} after:${afterRecent}`, maxPages: 2 },
      { q: `${PAYMENT_QUERY} after:${afterRecent}`, maxPages: 1 },
      { q: `${LEADS_AND_REVIEWS_QUERY} after:${afterWeek}`, maxPages: 1 },
    ];
  }

  const afterWeek = gmailQueryDate(addDays(today, -7));
  const after35 = gmailQueryDate(addDays(today, -35));
  const after45 = gmailQueryDate(addDays(today, -45));
  return [
    { q: `${BASE_QUERY} after:${afterWeek}`, maxPages: 2 },
    { q: `${PAYMENT_QUERY} after:${after35}`, maxPages: 1 },
    { q: `${LEADS_AND_REVIEWS_QUERY} after:${after35}`, maxPages: 2 },
    {
      q: `${BASE_QUERY} subject:("new booking" OR "coming up soon" OR postponed OR canceled OR cancelled) after:${after45} before:${afterWeek}`,
      maxPages: 2,
    },
    {
      q: `${BASE_QUERY} subject:(modified OR unassigned OR "Cash/check") after:${after35} before:${afterWeek}`,
      maxPages: 2,
    },
  ];
}

let activeSyncPromise: Promise<{ synced: number; email: string | null }> | null = null;
let lastSyncFailureAt = 0;

export function shouldSkipAutoPoll(
  state: Pick<NorthLivePersistedState, "lastSyncAt" | "lastSyncStatus" | "updatedAt">,
  nowMs = Date.now(),
): boolean {
  if (lastSyncFailureAt && nowMs - lastSyncFailureAt < 75_000) return true;
  if (
    state.lastSyncStatus === "syncing" &&
    state.updatedAt &&
    nowMs - state.updatedAt < 45_000
  ) {
    return true;
  }
  if (
    state.lastSyncStatus === "error" &&
    state.updatedAt &&
    nowMs - state.updatedAt < 75_000
  ) {
    return true;
  }
  if (state.lastSyncAt && nowMs - state.lastSyncAt < 900_000) return true;
  return false;
}

export async function syncGmail(options: { full?: boolean } = {}): Promise<{
  synced: number;
  email: string | null;
}> {
  if (activeSyncPromise) return activeSyncPromise;

  activeSyncPromise = (async () => {
    const auth = await getValidAccessToken();
    if (!auth) {
      throw new Error("Gmail ainda não está conectado.");
    }

    await saveState((cur) => ({
      ...cur,
      gmailConnected: true,
      gmailEmail: auth.email || cur.gmailEmail,
      lastSyncStatus: "syncing",
      lastSyncError: null,
    }));

    const currentState = await loadState();
    const hadMessagesBefore = Object.keys(currentState.messages).length > 0;
    const messagesMap: Record<string, ParsedMessage> = { ...currentState.messages };
    let newlyParsed = 0;
    const newlyIngested: ParsedMessage[] = [];
    let dirtySinceCheckpoint = 0;

    async function flushCheckpoint(markDone: boolean, markFullDone: boolean) {
      const now = Date.now();
      await saveState((cur) => ({
        ...cur,
        gmailConnected: true,
        gmailEmail: auth?.email || cur.gmailEmail,
        ...(markDone
          ? {
              lastSyncAt: now,
              lastFullSyncAt: markFullDone ? now : cur.lastFullSyncAt,
              lastSyncStatus: "ok" as const,
              lastSyncError: null,
            }
          : {}),
        messages: { ...cur.messages, ...messagesMap },
      }));
      dirtySinceCheckpoint = 0;
    }

    try {
      const queries = buildSyncQueries(Boolean(options.full), Date.now());

      const queryIdGroups: string[][] = [];
      for (const { q, maxPages } of queries) {
        queryIdGroups.push(await gmailListMessageIds(auth.accessToken, q, maxPages));
        if (queries.length > 1) await sleep(150);
      }

      // Round-robin across query groups so every category (bookings, payments,
      // leads/reviews) gets a share of the per-sync fetch budget. Without this,
      // the first query always fills the budget and the rest starve forever.
      const seenIds = new Set<string>();
      const missingIds: string[] = [];
      let advanced = true;
      while (advanced) {
        advanced = false;
        for (const group of queryIdGroups) {
          const id = group.shift();
          if (!id) continue;
          advanced = true;
          if (seenIds.has(id)) continue;
          seenIds.add(id);
          const existing = messagesMap[id];
          if (existing && (existing.k === "notice" || (existing.full && (existing.pv ?? 1) >= PARSER_VERSION))) {
            continue;
          }
          missingIds.push(id);
        }
      }

      const batchIds = missingIds.slice(0, MAX_FETCH_PER_SYNC);
      const hasRemaining = missingIds.length > batchIds.length;
      const nowAtFetch = Date.now();

      for (const id of batchIds) {
        const wasKnown = Boolean(messagesMap[id]);
        const raw = await gmailGetMessageFull(auth.accessToken, id);
        const extracted = extractGmailMessageContent(raw);
        const parsed = parseMessage(extracted);
        messagesMap[id] = parsed;
        if (!wasKnown && nowAtFetch - parsed.t < 12 * 3_600_000) {
          newlyIngested.push(parsed);
        }
        newlyParsed++;
        dirtySinceCheckpoint++;
        if (dirtySinceCheckpoint >= CHECKPOINT_EVERY) {
          await flushCheckpoint(false, false);
        }
        await sleep(60);
      }

      // Ensure any status-only messages with unknown bookings still have full details (within remaining budget)
      const budgetLeft = Math.max(0, MAX_FETCH_PER_SYNC - batchIds.length);
      if (budgetLeft > 0) {
        const rebuilt = buildSchedule(messagesMap, currentState.recurring, Date.now());
        const knownIds = new Set(Object.values(rebuilt.O).map((o) => o.id));
        const extraStatusIds = Object.values(messagesMap)
          .filter(
            (m) =>
              m.k !== "notice" &&
              (!m.full || (m.pv ?? 1) < PARSER_VERSION) &&
              STATUS_EVENT_KINDS.has(m.k) &&
              m.bid &&
              !knownIds.has(m.bid),
          )
          .slice(0, budgetLeft)
          .map((m) => m.id);

        for (const id of extraStatusIds) {
          const raw = await gmailGetMessageFull(auth.accessToken, id);
          messagesMap[id] = parseMessage(extractGmailMessageContent(raw));
          newlyParsed++;
          dirtySinceCheckpoint++;
          await sleep(60);
        }
      }

      lastSyncFailureAt = 0;
      await flushCheckpoint(true, Boolean(options.full) && !hasRemaining);

      if (newlyIngested.length > 0) {
        const pushPayloads = buildPushPayloadsForNewMessages(
          newlyIngested,
          hadMessagesBefore,
          Date.now(),
        );
        if (pushPayloads.length > 0) {
          emitRealtimeEvent("alert", pushPayloads[0].title);
          const pushResult = await dispatchPushNotifications(pushPayloads).catch(
            () => null,
          );
          if (pushResult) {
            console.info("[push] dispatched", pushResult);
          }
        }
      }

      return { synced: newlyParsed, email: auth.email };
    } catch (err) {
      lastSyncFailureAt = Date.now();
      const msg = err instanceof Error ? err.message : "Erro desconhecido no Gmail.";
      if (newlyParsed > 0) {
        await flushCheckpoint(true, false).catch(() => undefined);
        return { synced: newlyParsed, email: auth.email };
      }
      await saveState((cur) => ({
        ...cur,
        lastSyncStatus: "error",
        lastSyncError: msg,
      }));
      throw err;
    }
  })().finally(() => {
    activeSyncPromise = null;
  });

  return activeSyncPromise;
}
