import { NextResponse } from "next/server";
import { syncGmail } from "@/lib/server/gmail-sync";
import { loadOAuthTokens } from "@/lib/server/store";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tokens = await loadOAuthTokens();
  if (!tokens?.refreshToken) {
    return NextResponse.json({ ok: true, skipped: "gmail_not_connected" });
  }

  try {
    const res = await syncGmail({ full: false });
    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "sync_failed";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
