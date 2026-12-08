import { sendNotification, setVapidDetails } from "web-push";
import { notificationCopyForMessage } from "@/lib/north-live/notification-copy";
import { ALERT_KIND_META } from "@/lib/north-live/schedule-engine";
import { etParts } from "@/lib/north-live/time";
import type { ParsedMessage, PushSubscriptionRecord } from "@/lib/north-live/types";
import { deletePushSubscription, loadPushSubscriptions } from "./store";

export interface PushNotificationPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
  badgeCount?: number;
}

let vapidInitialized = false;

export function getVapidPublicKey(): string {
  return (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "").trim();
}

export function isWebPushConfigured(): boolean {
  return Boolean(
    getVapidPublicKey() &&
      process.env.VAPID_PRIVATE_KEY?.trim() &&
      process.env.VAPID_SUBJECT?.trim(),
  );
}

function ensureVapidConfigured(): boolean {
  if (!isWebPushConfigured()) return false;
  if (!vapidInitialized) {
    setVapidDetails(
      process.env.VAPID_SUBJECT!.trim(),
      getVapidPublicKey(),
      process.env.VAPID_PRIVATE_KEY!.trim(),
    );
    vapidInitialized = true;
  }
  return true;
}

/**
 * Converts newly ingested Booking Koala / Square / Venmo messages into concise
 * iPhone push payloads. On initial historical backfill (`hadMessagesBefore === false`),
 * avoids flooding with old days and emits only critical alerts from today (or a single summary).
 */
export function buildPushPayloadsForNewMessages(
  newMessages: ParsedMessage[],
  hadMessagesBefore: boolean,
  nowMs: number = Date.now(),
): PushNotificationPayload[] {
  if (newMessages.length === 0) return [];

  const todayKey = etParts(nowMs).key;
  const freshMessages = hadMessagesBefore
    ? newMessages
    : newMessages.filter((m) => etParts(m.t).key === todayKey && nowMs - m.t < 4 * 3_600_000);

  if (!hadMessagesBefore && freshMessages.length === 0) {
    return [
      {
        title: "✅ North Live pronto",
        body: "Agenda e pagamentos sincronizados neste aparelho.",
        url: "/?tab=agenda",
        tag: "north-live-seed",
      },
    ];
  }

  const payloads: PushNotificationPayload[] = [];
  const sorted = [...freshMessages].sort((a, b) => b.t - a.t).slice(0, 8);

  for (const msg of sorted) {
    if (msg.k === "rem") continue;

    const isStatus = msg.k === "otw" || msg.k === "in" || msg.k === "out";
    if (!isStatus && !ALERT_KIND_META[msg.k]) continue;

    const copy = notificationCopyForMessage(msg, nowMs);
    payloads.push({
      title: copy.title,
      body: copy.body,
      url: `/?tab=${copy.tab}`,
      tag: isStatus ? `nl-status-${msg.id}` : `nl-alert-${msg.id}`,
    });
  }

  return payloads;
}

const RETRYABLE_PUSH_STATUS = new Set([429, 500, 502, 503, 504]);

async function sendPushWithRetry(
  subscription: PushSubscriptionRecord["subscription"],
  encoded: string,
): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await sendNotification(subscription, encoded, {
        TTL: 3600,
        urgency: "high",
      });
      return;
    } catch (err: unknown) {
      const statusCode =
        typeof err === "object" && err && "statusCode" in err
          ? Number((err as { statusCode?: number }).statusCode)
          : 0;
      if (attempt >= 2 || !RETRYABLE_PUSH_STATUS.has(statusCode)) throw err;
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
}

export async function dispatchPushNotifications(
  payloads: PushNotificationPayload[],
): Promise<{ sent: number; failed: number; totalTargets: number }> {
  if (payloads.length === 0 || !ensureVapidConfigured()) {
    return { sent: 0, failed: 0, totalTargets: 0 };
  }

  const baseSubscriptions = await loadPushSubscriptions();
  if (baseSubscriptions.length === 0) {
    return { sent: 0, failed: 0, totalTargets: 0 };
  }

  let sent = 0;
  let failed = 0;

  for (const payload of payloads) {
    const targetSubs = baseSubscriptions;
    if (targetSubs.length === 0) continue;

    const encoded = JSON.stringify(payload);
    await Promise.allSettled(
      targetSubs.map(async (sub) => {
        try {
          await sendPushWithRetry(sub.subscription, encoded);
          sent++;
        } catch (err: unknown) {
          failed++;
          const statusCode =
            typeof err === "object" && err && "statusCode" in err
              ? Number((err as { statusCode?: number }).statusCode)
              : 0;
          let endpointHost = "unknown";
          try {
            endpointHost = new URL(sub.endpoint).host;
          } catch {
            /* keep unknown */
          }
          console.error("[push] delivery failed", { statusCode, endpointHost });
          if ([401, 403, 404, 410].includes(statusCode)) {
            await deletePushSubscription(sub.endpoint).catch(() => undefined);
          }
        }
      }),
    );
  }

  return { sent, failed, totalTargets: baseSubscriptions.length };
}
