import { NextResponse } from "next/server";
import { loadState } from "@/lib/server/store";
import { isUazapiConfigured } from "@/lib/server/uazapi";

export async function GET() {
  const state = await loadState();
  return NextResponse.json({
    ok: true,
    gmailConnected: state.gmailConnected,
    lastSyncAt: state.lastSyncAt,
    uazapiConfigured: isUazapiConfigured(),
  });
}
