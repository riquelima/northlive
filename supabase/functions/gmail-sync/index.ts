import webPush from "npm:web-push@3.6.7";
import { PARSER_VERSION, parseMessage } from "./parser.ts";
import { extractGmailMessageContent } from "./mime.ts";
import { notificationCopyForMessage, ALERT_KIND_META } from "./copy.ts";
import { addDays, etParts, gmailQueryDate } from "./time.ts";
import type { ParsedMessage } from "./types.ts";

const BASE_QUERY =
  '(from:contact@northcleaningatl.com OR from:bookingkoala.com) "Hi North Cleaning ATL"';
const PAYMENT_QUERY =
  '(from:aninha_448@hotmail.com OR from:venmo@venmo.com OR from:squareup.com OR from:square.com OR from:inform.bill.com) subject:("payment received from" OR "paid you" OR "to your Venmo account" OR "Square has sent you" OR "refund for" OR "sent you a payment" OR "sent you $")';
const LEADS_AND_REVIEWS_QUERY =
  '(from:businessprofile-noreply@google.com OR subject:"fez uma avaliação")';

const MAX_FETCH_PER_SYNC = 45;

function env(name: string): string {
  return (Deno.env.get(name) || "").trim();
}

async function rest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T | null> {
  const url = `${env("SUPABASE_URL")}/rest/v1/${path}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      apikey: env("SUPABASE_SERVICE_ROLE_KEY"),
      Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  if (!res.ok) return null;
  const text = await res.text();
  return text ? (JSON.parse(text) as T) : null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function gmailJson<T>(url: string, accessToken: string): Promise<T> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (res.ok) return (await res.json()) as T;
    const body = await res.text();
    const rateLimited =
      res.status === 429 ||
      (res.status === 403 &&
        /quota|rateLimitExceeded|userRateLimitExceeded/i.test(body));
    if (attempt < 2 && rateLimited) {
      await sleep(2000);
      continue;
    }
    throw new Error(`gmail ${res.status}`);
  }
  throw new Error("gmail unreachable");
}

async function listIds(
  accessToken: string,
  q: string,
  maxPages: number,
): Promise<string[]> {
  const ids: string[] = [];
  let pageToken = "";
  for (let page = 0; page < maxPages; page++) {
    const url = new URL(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages",
    );
    url.searchParams.set("q", q);
    url.searchParams.set("maxResults", "100");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const data = await gmailJson<{ messages?: Array<{ id: string }>; nextPageToken?: string }>(
      url.toString(),
      accessToken,
    );
    for (const m of data.messages || []) ids.push(m.id);
    pageToken = data.nextPageToken || "";
    if (!pageToken) break;
  }
  return ids;
}

async function dispatchPushes(
  newMessages: ParsedMessage[],
  hadMessagesBefore: boolean,
): Promise<number> {
  const pub = env("VAPID_PUBLIC_KEY") || env("NEXT_PUBLIC_VAPID_PUBLIC_KEY");
  const priv = env("VAPID_PRIVATE_KEY");
  const subject = env("VAPID_SUBJECT");
  if (!pub || !priv || !subject || !newMessages.length) return 0;

  const now = Date.now();
  const todayKey = etParts(now).key;
  const fresh = hadMessagesBefore
    ? newMessages
    : newMessages.filter(
        (m) => etParts(m.t).key === todayKey && now - m.t < 4 * 3_600_000,
      );
  if (!fresh.length && !hadMessagesBefore) return 0;

  const payloads: Array<{ title: string; body: string; url: string; tag: string }> = [];
  const sorted = [...fresh].sort((a, b) => b.t - a.t).slice(0, 8);
  for (const msg of sorted) {
    if (msg.k === "rem") continue;
    const isStatus = msg.k === "otw" || msg.k === "in" || msg.k === "out";
    if (!isStatus && !(ALERT_KIND_META as Record<string, unknown>)[msg.k]) continue;
    const copy = notificationCopyForMessage(msg, now);
    payloads.push({
      title: copy.title,
      body: copy.body,
      url: `/?tab=${copy.tab}`,
      tag: isStatus ? `nl-status-${msg.id}` : `nl-alert-${msg.id}`,
    });
  }
  if (!payloads.length) return 0;

  const subs = await rest<
    Array<{ endpoint: string; subscription: { endpoint: string; keys: { p256dh: string; auth: string } } }>
  >("nl_push_subscriptions?select=endpoint,subscription");
  if (!subs?.length) return 0;

  webPush.setVapidDetails(subject, pub, priv);
  let sent = 0;
  const dead: string[] = [];
  for (const payload of payloads) {
    for (const sub of subs) {
      try {
        await webPush.sendNotification(sub.subscription, JSON.stringify(payload));
        sent++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) dead.push(sub.endpoint);
      }
    }
  }
  for (const endpoint of new Set(dead)) {
    await rest(
      `nl_push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`,
      { method: "DELETE" },
    );
  }
  return sent;
}

Deno.serve(async (req: Request) => {
  const syncSecret = env("SYNC_SECRET");
  if (!syncSecret || req.headers.get("x-sync-secret") !== syncSecret) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const tokenRows = await rest<
      Array<{
        email: string | null;
        client_id: string;
        refresh_token: string;
        access_token: string | null;
        expires_at: number | null;
      }>
    >("nl_oauth_tokens?id=eq.gmail_primary&limit=1");
    const tokens = tokenRows?.[0];
    if (!tokens?.refresh_token) {
      return Response.json({ ok: true, skipped: "gmail_not_connected" });
    }

    const clientId = env("GOOGLE_CLIENT_ID") || tokens.client_id;
    const clientSecret = env("GOOGLE_CLIENT_SECRET");
    if (!clientId || !clientSecret) {
      return Response.json({ error: "google_oauth_not_configured" }, { status: 500 });
    }

    let accessToken = tokens.access_token || "";
    if (!accessToken || !tokens.expires_at || tokens.expires_at - Date.now() < 60_000) {
      const body = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: tokens.refresh_token,
        grant_type: "refresh_token",
      });
      const res = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });
      const json = (await res.json()) as { access_token?: string; expires_in?: number };
      if (!res.ok || !json.access_token) {
        return Response.json({ error: "token_refresh_failed" }, { status: 502 });
      }
      accessToken = json.access_token;
      await rest("nl_oauth_tokens?id=eq.gmail_primary", {
        method: "PATCH",
        body: JSON.stringify({
          access_token: accessToken,
          expires_at: Date.now() + (json.expires_in ?? 3600) * 1000,
          updated_at: new Date().toISOString(),
        }),
      });
    }

    const stateRows = await rest<
      Array<{ messages: Record<string, ParsedMessage>; last_sync_at: string | null; gmail_email: string | null }>
    >("nl_state?id=eq.default&limit=1&select=messages,last_sync_at,gmail_email");
    const stateRow = stateRows?.[0];
    if (!stateRow) return Response.json({ error: "state_not_found" }, { status: 500 });
    const messagesMap: Record<string, ParsedMessage> = { ...(stateRow.messages || {}) };
    const hadMessagesBefore = Object.keys(messagesMap).length > 0;

    const today = etParts(Date.now());
    const afterRecent = gmailQueryDate(addDays(today, -2));
    const afterWeek = gmailQueryDate(addDays(today, -7));
    const queries = [
      { q: `${BASE_QUERY} after:${afterRecent}`, maxPages: 2 },
      { q: `${PAYMENT_QUERY} after:${afterRecent}`, maxPages: 1 },
      { q: `${LEADS_AND_REVIEWS_QUERY} after:${afterWeek}`, maxPages: 1 },
    ];

    const groups: string[][] = [];
    for (const { q, maxPages } of queries) {
      groups.push(await listIds(accessToken, q, maxPages));
      await sleep(150);
    }

    const seen = new Set<string>();
    const missing: string[] = [];
    let advanced = true;
    while (advanced) {
      advanced = false;
      for (const group of groups) {
        const id = group.shift();
        if (!id) continue;
        advanced = true;
        if (seen.has(id)) continue;
        seen.add(id);
        const existing = messagesMap[id];
        if (
          existing &&
          (existing.k === "notice" ||
            (existing.full && (existing.pv ?? 1) >= PARSER_VERSION))
        ) {
          continue;
        }
        missing.push(id);
      }
    }

    const batch = missing.slice(0, MAX_FETCH_PER_SYNC);
    const newlyIngested: ParsedMessage[] = [];
    const fetchNow = Date.now();
    for (const id of batch) {
      const wasKnown = Boolean(messagesMap[id]);
      const raw = await gmailJson(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`,
        accessToken,
      );
      const parsed = parseMessage(extractGmailMessageContent(raw));
      messagesMap[id] = parsed;
      if (!wasKnown && fetchNow - parsed.t < 12 * 3_600_000) {
        newlyIngested.push(parsed);
      }
      await sleep(60);
    }

    const cutoff = Date.now() - 50 * 86_400_000;
    const pruned: Record<string, ParsedMessage> = {};
    for (const [id, msg] of Object.entries(messagesMap)) {
      if (msg && msg.t >= cutoff) pruned[id] = msg;
    }

    const nowIso = new Date().toISOString();
    await rest("nl_state?id=eq.default", {
      method: "PATCH",
      body: JSON.stringify({
        messages: pruned,
        gmail_connected: true,
        gmail_email: tokens.email || stateRow.gmail_email,
        last_sync_at: nowIso,
        last_sync_status: "ok",
        last_sync_error: null,
        updated_at: nowIso,
      }),
    });
    await rest("nl_sync_events", {
      method: "POST",
      body: JSON.stringify({
        id: `sync-${Date.now()}`,
        revision: Date.now(),
        event_type: "state_updated",
        summary: "ok",
        updated_at: nowIso,
      }),
    });

    const pushes = await dispatchPushes(newlyIngested, hadMessagesBefore);
    return Response.json({
      ok: true,
      synced: batch.length,
      newMessages: newlyIngested.length,
      pushes,
      remaining: missing.length - batch.length,
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "sync_failed" },
      { status: 500 },
    );
  }
});
