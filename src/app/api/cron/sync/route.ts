import { NextResponse } from "next/server";
import { shouldSkipAutoPoll, syncGmail } from "@/lib/server/gmail-sync";
import { loadOAuthTokens, loadState } from "@/lib/server/store";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tokens = await loadOAuthTokens();
  if (!tokens?.refreshToken) {
    return NextResponse.json({ ok: true, skipped: "gmail_not_connected" });
  }

  const state = await loadState();
  if (shouldSkipAutoPoll(state.lastSyncAt)) {
    return NextResponse.json({ ok: true, skipped: "recent_sync" });
  }

  try {
    const needsFull = !state.lastFullSyncAt;
    const res = await syncGmail({ full: needsFull });
    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "sync_failed";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
