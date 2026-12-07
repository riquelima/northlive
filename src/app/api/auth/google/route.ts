import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { OAUTH_STATE_COOKIE_NAME, getServerSession } from "@/lib/server/auth";
import { buildGoogleOAuthUrl } from "@/lib/server/gmail-sync";
import { getRequestOrigin, isHttpsRequest } from "@/lib/server/origin";

export async function GET(request: Request) {
  const session = await getServerSession();
  const origin = getRequestOrigin(request);

  if (!session || session.role !== "admin") {
    return NextResponse.redirect(new URL("/?auth=admin_required", origin));
  }

  try {
    const state = crypto.randomBytes(24).toString("base64url");
    const cookieStore = await cookies();
    cookieStore.set(OAUTH_STATE_COOKIE_NAME, state, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttpsRequest(request),
      path: "/",
      maxAge: 600,
    });

    const authUrl = buildGoogleOAuthUrl({ origin, state });
    return NextResponse.redirect(authUrl);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "oauth_config_error";
    return NextResponse.redirect(
      new URL(`/?gmail_error=${encodeURIComponent(msg)}`, origin),
    );
  }
}
