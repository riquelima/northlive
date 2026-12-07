import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  OAUTH_STATE_COOKIE_NAME,
  getServerSession,
  setSessionCookie,
  verifyOAuthStateToken,
} from "@/lib/server/auth";
import { exchangeGoogleCode, syncGmail } from "@/lib/server/gmail-sync";
import { getRequestOrigin, isHttpsRequest } from "@/lib/server/origin";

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

  const cookieStore = await cookies();
  const expectedState = cookieStore.get(OAUTH_STATE_COOKIE_NAME)?.value;
  cookieStore.delete(OAUTH_STATE_COOKIE_NAME);

  const session = await getServerSession();
  const signedIdentity = verifyOAuthStateToken(state);

  if (!code || !state) {
    return NextResponse.redirect(
      new URL("/?gmail_error=invalid_oauth_state", origin),
    );
  }

  // If the OAuth state cookie exists (same browser context), enforce exact match.
  // On iOS PWA standalone, OAuth opens in SafariViewController with isolated cookies,
  // so the HMAC-signed state token safely proves this flow came from an admin session.
  if (expectedState && state !== expectedState) {
    return NextResponse.redirect(
      new URL("/?gmail_error=invalid_oauth_state", origin),
    );
  }

  const hasValidAdminCookie = Boolean(session && session.role === "admin" && expectedState);
  if (!hasValidAdminCookie && !signedIdentity) {
    return NextResponse.redirect(
      new URL(session ? "/?gmail_error=invalid_oauth_state" : "/?auth=admin_required", origin),
    );
  }

  if (!session && signedIdentity) {
    await setSessionCookie(signedIdentity, { isHttps: isHttpsRequest(request) });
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
