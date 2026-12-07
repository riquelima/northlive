import { STATUS_EVENT_KINDS, parseMessage } from "@/lib/north-live/email-parser";
import { buildSchedule } from "@/lib/north-live/schedule-engine";
import { addDays, etParts, gmailQueryDate, type ETDateParts } from "@/lib/north-live/time";
import type { ParsedMessage } from "@/lib/north-live/types";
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
const SUB_QUERIES = [
  'subject:"On the Way"',
  'subject:"clocked in"',
  'subject:"clocked out"',
  'subject:"coming up soon"',
  '-subject:"On the Way" -subject:clocked -subject:"coming up soon"',
] as const;

const PAYMENT_QUERY =
  '(from:aninha_448@hotmail.com OR from:venmo@venmo.com OR from:squareup.com OR from:square.com) subject:("payment received from" OR "paid you" OR "to your Venmo account" OR "Square has sent you" OR "refund for")';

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

async function runPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let index = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length || 1) }, async () => {
      while (index < items.length) {
        const item = items[index++];
        await worker(item);
      }
    }),
  );
}

async function gmailListMessageIds(
  accessToken: string,
  query: string,
): Promise<string[]> {
  const url = new URL("https://gmail.googleapis.com/gmail/v1/users/me/messages");
  url.searchParams.set("q", query);
  url.searchParams.set("maxResults", "50");

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gmail API list (${res.status}): ${errText.slice(0, 180)}`);
  }
  const json = (await res.json()) as { messages?: Array<{ id: string }> };
  return (json.messages || []).map((m) => m.id);
}

async function gmailGetMessageFull(
  accessToken: string,
  id: string,
): Promise<GmailApiMessageResource> {
  const url = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=full`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gmail API get (${res.status}): ${errText.slice(0, 180)}`);
  }
  return (await res.json()) as GmailApiMessageResource;
}

function buildDayQueries(day: ETDateParts): string[] {
  const after = gmailQueryDate(day);
  const before = gmailQueryDate(addDays(day, 1));
  return [
    ...SUB_QUERIES.map((sub) => `${BASE_QUERY} ${sub} after:${after} before:${before}`),
    `${PAYMENT_QUERY} after:${after} before:${before}`,
  ];
}

function buildSyncQueries(full: boolean, nowMs: number): string[] {
  const today = etParts(nowMs);
  if (!full) {
    return [...buildDayQueries(today), ...buildDayQueries(addDays(today, -1))];
  }

  const queries = [...buildDayQueries(today), ...buildDayQueries(addDays(today, -1))];
  for (let i = 2; i <= 7; i++) {
    const d = addDays(today, -i);
    const after = gmailQueryDate(d);
    const before = gmailQueryDate(addDays(d, 1));
    queries.push(
      `${BASE_QUERY} ${SUB_QUERIES[4]} after:${after} before:${before}`,
      `${PAYMENT_QUERY} after:${after} before:${before}`,
    );
  }

  for (const [startAgo, endAgo] of [
    [60, 45],
    [45, 30],
    [30, 20],
    [20, 14],
    [14, 8],
  ] as const) {
    queries.push(
      `${BASE_QUERY} subject:("new booking" OR modified OR unassigned OR canceled OR cancelled OR postponed) after:${gmailQueryDate(addDays(today, -startAgo))} before:${gmailQueryDate(addDays(today, -endAgo))}`,
    );
  }

  return queries;
}

let activeSyncPromise: Promise<{ synced: number; email: string | null }> | null = null;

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

    try {
      const currentState = await loadState();
      const hadMessagesBefore = Object.keys(currentState.messages).length > 0;
      const messagesMap: Record<string, ParsedMessage> = { ...currentState.messages };
      const queries = buildSyncQueries(Boolean(options.full), Date.now());

      const uniqueIds = new Set<string>();
      await runPool(queries, 4, async (q) => {
        const ids = await gmailListMessageIds(auth.accessToken, q);
        for (const id of ids) uniqueIds.add(id);
      });

      const missingIds = [...uniqueIds].filter(
        (id) => !messagesMap[id] || !messagesMap[id].full,
      );

      let newlyParsed = 0;
      const newlyIngested: ParsedMessage[] = [];
      // Fetch metadata/bodies for unseen messages, prioritizing non-status and missing booking details
      await runPool(missingIds, 6, async (id) => {
        const wasKnown = Boolean(messagesMap[id]);
        const raw = await gmailGetMessageFull(auth.accessToken, id);
        const extracted = extractGmailMessageContent(raw);
        const parsed = parseMessage(extracted);
        messagesMap[id] = parsed;
        if (!wasKnown) newlyIngested.push(parsed);
        newlyParsed++;
      });

      // Ensure any status-only messages with unknown bookings still have full details
      const rebuilt = buildSchedule(messagesMap, currentState.recurring, Date.now());
      const knownIds = new Set(Object.values(rebuilt.O).map((o) => o.id));
      const extraStatusIds = Object.values(messagesMap)
        .filter(
          (m) =>
            !m.full &&
            STATUS_EVENT_KINDS.has(m.k) &&
            m.bid &&
            !knownIds.has(m.bid),
        )
        .map((m) => m.id);

      await runPool(extraStatusIds, 4, async (id) => {
        const raw = await gmailGetMessageFull(auth.accessToken, id);
        messagesMap[id] = parseMessage(extractGmailMessageContent(raw));
        newlyParsed++;
      });

      const now = Date.now();
      await saveState((cur) => ({
        ...cur,
        gmailConnected: true,
        gmailEmail: auth.email || cur.gmailEmail,
        lastSyncAt: now,
        lastFullSyncAt: options.full ? now : cur.lastFullSyncAt,
        lastSyncStatus: "ok",
        lastSyncError: null,
        messages: { ...cur.messages, ...messagesMap },
      }));

      if (newlyIngested.length > 0) {
        const pushPayloads = buildPushPayloadsForNewMessages(
          newlyIngested,
          hadMessagesBefore,
          now,
        );
        if (pushPayloads.length > 0) {
          emitRealtimeEvent("alert", pushPayloads[0].title);
          await dispatchPushNotifications(pushPayloads).catch(() => undefined);
        }
      }

      return { synced: newlyParsed, email: auth.email };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro desconhecido no Gmail.";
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
