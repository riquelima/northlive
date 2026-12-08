import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { PARSER_VERSION } from "@/lib/north-live/email-parser";
import type { ParsedMessage } from "@/lib/north-live/types";
import { notificationCopyForMessage } from "@/lib/north-live/notification-copy";
import { dispatchPushNotifications } from "@/lib/server/push";
import { emitRealtimeEvent } from "@/lib/server/realtime";
import { saveState } from "@/lib/server/store";

function verifyZelleSecret(request: Request): boolean {
  const expected =
    (process.env.ZELLE_WEBHOOK_SECRET || process.env.CRON_SECRET || "").trim();
  if (!expected) return false;

  const auth = (request.headers.get("authorization") || "").trim();
  const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const headerSecret = (request.headers.get("x-webhook-secret") || "").trim();
  const urlToken = (new URL(request.url).searchParams.get("token") || "").trim();
  const provided = bearer || headerSecret || urlToken;

  if (!provided || provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

function parseZellePayload(body: Record<string, unknown>): {
  cu: string;
  amt: string;
  rawText: string;
} {
  const rawText = String(
    body["mensage "] ??
      body.mensage ??
      body.message ??
      body.text ??
      body.assunto ??
      "",
  ).trim();

  const explicitCu = String(body.cu || body.nome || body.customer || "").trim();
  const explicitAmtRaw = String(body.amt || body.valor || body.amount || "").trim();

  const bofaNameMatch =
    /^(?:BofA:\s*)?(.+?)\s+sent you\b/i.exec(rawText) ||
    /from\s+(.+?)\s+(?:via|with)\s+Zelle/i.exec(rawText);
  const amtMatch = /\$?\s*([\d,]+(?:\.\d{1,2})?)/.exec(
    explicitAmtRaw || (/\$[\d,]+(?:\.\d{1,2})?/.exec(rawText)?.[0] ?? ""),
  );

  const cu = (explicitCu || bofaNameMatch?.[1] || "Cliente Zelle").trim();
  const numeric = amtMatch ? parseFloat(amtMatch[1].replace(/,/g, "")) : 0;
  const amt = numeric > 0 ? `$${numeric.toFixed(2)}` : "";

  return { cu, amt, rawText };
}

export async function POST(request: Request) {
  if (!verifyZelleSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const parsed = parseZellePayload(body);
  if (!parsed.amt && !parsed.rawText) {
    return NextResponse.json(
      { error: "Payload Zelle sem valor ou texto." },
      { status: 400 },
    );
  }

  const now = Date.now();
  const timeBucket = Math.floor(now / 120_000); // dedup identical retries inside 2 min
  const fingerprint = crypto
    .createHash("sha1")
    .update(`${parsed.cu.toLowerCase()}|${parsed.amt}|${timeBucket}`)
    .digest("hex")
    .slice(0, 12);
  const msgId =
    typeof body.id === "string" && body.id.trim()
      ? `zelle_${body.id.trim()}`
      : `zelle_${fingerprint}`;

  const msg: ParsedMessage = {
    id: msgId,
    t: typeof body.t === "number" && Number.isFinite(body.t) ? body.t : now,
    k: "rcv",
    s: parsed.rawText
      ? parsed.rawText.slice(0, 160)
      : `Zelle ${parsed.amt} de ${parsed.cu}`,
    cu: parsed.cu,
    amt: parsed.amt,
    d: "Zelle",
    full: 1,
    pv: PARSER_VERSION,
  };

  let inserted = false;
  await saveState((cur) => {
    if (cur.messages[msgId]) return cur;
    inserted = true;
    return {
      ...cur,
      messages: {
        ...cur.messages,
        [msgId]: msg,
      },
    };
  });

  let push = { sent: 0, failed: 0, totalTargets: 0 };
  if (inserted) {
    emitRealtimeEvent("alert", `Zelle ${msg.amt || ""} · ${msg.cu}`);
    const copy = notificationCopyForMessage(msg);
    push = await dispatchPushNotifications([
      {
        title: copy.title,
        body: copy.body,
        url: `/?tab=${copy.tab}`,
        tag: `nl-zelle-${msgId}`,
      },
    ]).catch(() => ({ sent: 0, failed: 0, totalTargets: 0 }));
    console.info("[push] zelle", push);
  }

  return NextResponse.json({
    ok: true,
    id: msgId,
    inserted,
    cu: msg.cu,
    amt: msg.amt,
    push,
  });
}
