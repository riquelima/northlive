import type { LeadCallInfo, LeadCallStatus } from "@/lib/north-live/types";
import { loadState, saveState } from "./store";

const ACTIVE: ReadonlySet<LeadCallStatus> = new Set(["queued", "calling"]);
const MAX_AGE_MS = 2 * 60 * 60_000;
const MAX_PER_RUN = 6;
const MIN_INTERVAL_MS = 10_000;

let lastRun = 0;

const TWILIO_BASE = "https://api.twilio.com/2010-04-01";

function twilioConfig(): { auth: string; accountSid: string } | null {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  if (!sid || !token) return null;
  return { auth: Buffer.from(`${sid}:${token}`).toString("base64"), accountSid: sid };
}

async function twilioCall(
  config: { auth: string; accountSid: string },
  callSid: string,
): Promise<{ status: string; duration: number } | null> {
  try {
    const res = await fetch(
      `${TWILIO_BASE}/Accounts/${config.accountSid}/Calls/${callSid}.json`,
      {
        headers: { Authorization: `Basic ${config.auth}` },
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { status?: string; duration?: string };
    return { status: json.status || "", duration: Number(json.duration || 0) };
  } catch {
    return null;
  }
}

async function conversation(
  conversationId: string,
): Promise<{ callSid: string | null; transferred: boolean }> {
  const key = process.env.ELEVENLABS_API_KEY?.trim();
  if (!key) return { callSid: null, transferred: false };
  try {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversations/${conversationId}`,
      {
        headers: { "xi-api-key": key },
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!res.ok) return { callSid: null, transferred: false };
    const json = (await res.json()) as {
      metadata?: { phone_call?: { call_sid?: string } };
      features_usage?: { transfer_to_number?: { used?: boolean } };
    };
    return {
      callSid: json.metadata?.phone_call?.call_sid || null,
      transferred: Boolean(json.features_usage?.transfer_to_number?.used),
    };
  } catch {
    return { callSid: null, transferred: false };
  }
}

export function mapCallStatus(status: string, duration: number): LeadCallStatus {
  if (status === "in-progress") return "answered";
  if (status === "completed") return duration > 0 ? "answered" : "no_answer";
  if (status === "busy") return "busy";
  if (status === "no-answer") return "no_answer";
  if (status === "failed" || status === "canceled") return "failed";
  return "calling"; // queued, initiated, ringing
}

/**
 * Polls Twilio (and ElevenLabs for the transfer flag) for calls that are still
 * open, so the Leads tab reflects the real outcome instead of a stale queue.
 */
export async function refreshLeadCalls(): Promise<void> {
  const now = Date.now();
  if (now - lastRun < MIN_INTERVAL_MS) return;
  lastRun = now;

  const twilio = twilioConfig();
  if (!twilio) return;

  const state = await loadState();
  const targets = Object.values(state.messages)
    .filter(
      (msg) =>
        msg.k === "lead" &&
        msg.call &&
        ACTIVE.has(msg.call.status) &&
        now - msg.call.at < MAX_AGE_MS,
    )
    .sort((a, b) => (b.call?.at || 0) - (a.call?.at || 0))
    .slice(0, MAX_PER_RUN);
  if (!targets.length) return;

  const updates: Record<string, LeadCallInfo> = {};
  for (const msg of targets) {
    const call = msg.call as LeadCallInfo;
    const info = call.sid ? await conversation(call.sid) : { callSid: null, transferred: false };
    const callSid = call.callSid || info.callSid;
    if (!callSid) continue;
    const result = await twilioCall(twilio, callSid);
    if (!result) continue;
    const status = info.transferred
      ? "transferred"
      : mapCallStatus(result.status, result.duration);
    if (status === call.status && call.callSid === callSid) continue;
    updates[msg.id] = { ...call, callSid, status };
  }

  if (Object.keys(updates).length) {
    await saveState((cur) => {
      const messages = { ...cur.messages };
      for (const [id, call] of Object.entries(updates)) {
        messages[id] = { ...messages[id], call };
      }
      return { ...cur, messages };
    });
  }
}
