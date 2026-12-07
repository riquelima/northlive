import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { OAUTH_STATE_COOKIE_NAME, getServerSession } from "@/lib/server/auth";
import { exchangeGoogleCode, syncGmail } from "@/lib/server/gmail-sync";
import { getRequestOrigin } from "@/lib/server/origin";

export async function GET(request: Request) {
  const origin = getRequestOrigin(request);
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");

  if (oauthError) {
    return NextResponse.redirect(
      new URL(`/?gmail_error=${encodeURIComponent(oauthError)}`, origin),
    );
  }

  const session = await getServerSession();
  if (!session || session.role !== "admin") {
    return NextResponse.redirect(new URL("/?auth=admin_required", origin));
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get(OAUTH_STATE_COOKIE_NAME)?.value;
  cookieStore.delete(OAUTH_STATE_COOKIE_NAME);

  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(
      new URL("/?gmail_error=invalid_oauth_state", origin),
    );
  }

  try {
    await exchangeGoogleCode({ code, origin });
    // Quick initial sync (Today + Yesterday) right away so data appears on landing,
    // followed by full 60-day sync triggered immediately by the frontend.
    await syncGmail({ full: false }).catch(() => undefined);
    return NextResponse.redirect(new URL("/?gmail=connected", origin));
  } catch (err) {
    const msg = err instanceof Error ? err.message : "token_exchange_failed";
    return NextResponse.redirect(
      new URL(`/?gmail_error=${encodeURIComponent(msg)}`, origin),
    );
  }
}
