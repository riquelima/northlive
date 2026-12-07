import { sendNotification, setVapidDetails } from "web-push";
import { ALERT_KIND_META } from "@/lib/north-live/schedule-engine";
import { etParts, formatTime } from "@/lib/north-live/time";
import type { ParsedMessage, PushSubscriptionRecord } from "@/lib/north-live/types";
import { deletePushSubscription, loadPushSubscriptions } from "./store";

export interface PushNotificationPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
  badgeCount?: number;
  adminOnly?: boolean;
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
        title: "North Live sincronizado",
        body: "Os e-mails do Booking Koala e pagamentos foram carregados no seu iPhone.",
        url: "/?tab=agenda",
        tag: "north-live-seed",
      },
    ];
  }

  const payloads: PushNotificationPayload[] = [];
  const sorted = [...freshMessages].sort((a, b) => b.t - a.t).slice(0, 8);

  for (const msg of sorted) {
    if (msg.k === "rem") continue;

    if (msg.k === "otw" || msg.k === "in" || msg.k === "out") {
      const verb =
        msg.k === "otw"
          ? "está a caminho"
          : msg.k === "in"
            ? "chegou na casa"
            : "finalizou a limpeza";
      const timeTxt = formatTime(etParts(msg.t).min);
      payloads.push({
        title: `${msg.who || "Cleaner"} ${verb}`,
        body: `${msg.cu || (msg.bid ? `Booking #${msg.bid}` : "Agenda")} · ${timeTxt}`,
        url: "/?tab=agenda",
        tag: `nl-status-${msg.id}`,
      });
      continue;
    }

    const meta = ALERT_KIND_META[msg.k];
    if (!meta) continue;

    const targetTab =
      meta.tab === "p" ? "pag" : meta.tab === "r" ? "rev" : "alertas";
    const subjectOrWho =
      msg.cu || (msg.bid ? `Booking #${msg.bid}` : "North Cleaning ATL");
    const detail = [msg.amt, msg.d || msg.s].filter(Boolean).join(" · ").slice(0, 140);

    payloads.push({
      title: `${meta.label}: ${subjectOrWho}`,
      body: detail || "Toque para ver detalhes no North Live.",
      url: `/?tab=${targetTab}`,
      tag: `nl-alert-${msg.id}`,
      adminOnly: meta.tab === "p",
    });
  }

  return payloads;
}

export async function dispatchPushNotifications(
  payloads: PushNotificationPayload[],
  audienceFilter?: (sub: PushSubscriptionRecord) => boolean,
): Promise<{ sent: number; failed: number; totalTargets: number }> {
  if (payloads.length === 0 || !ensureVapidConfigured()) {
    return { sent: 0, failed: 0, totalTargets: 0 };
  }

  const allSubscriptions = await loadPushSubscriptions();
  const baseSubscriptions = audienceFilter
    ? allSubscriptions.filter(audienceFilter)
    : allSubscriptions;
  if (baseSubscriptions.length === 0) {
    return { sent: 0, failed: 0, totalTargets: 0 };
  }

  let sent = 0;
  let failed = 0;

  for (const payload of payloads) {
    const targetSubs = payload.adminOnly
      ? baseSubscriptions.filter((sub) => sub.userRole === "admin")
      : baseSubscriptions;
    if (targetSubs.length === 0) continue;

    const { adminOnly: _adminOnly, ...wirePayload } = payload;
    const encoded = JSON.stringify(wirePayload);
    await Promise.allSettled(
      targetSubs.map(async (sub) => {
        try {
          await sendNotification(sub.subscription, encoded, {
            TTL: 3600,
            urgency: "high",
          });
          sent++;
        } catch (err: unknown) {
          failed++;
          const statusCode =
            typeof err === "object" && err && "statusCode" in err
              ? Number((err as { statusCode?: number }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            await deletePushSubscription(sub.endpoint).catch(() => undefined);
          }
        }
      }),
    );
  }

  return { sent, failed, totalTargets: baseSubscriptions.length };
}
