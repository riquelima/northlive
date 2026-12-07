import { NextResponse } from "next/server";
import { getServerSession, refreshSessionIfNeeded } from "@/lib/server/auth";
import { getGoogleOAuthConfig } from "@/lib/server/gmail-sync";
import { getRequestOrigin, isHttpsRequest } from "@/lib/server/origin";

export async function GET(request: Request) {
  const session = await getServerSession();
  if (session) {
    await refreshSessionIfNeeded(session, isHttpsRequest(request));
  }

  const origin = getRequestOrigin(request);
  const oauth = getGoogleOAuthConfig(origin);

  return NextResponse.json({
    authenticated: Boolean(session),
    user: session ? { email: session.email, role: session.role } : null,
    oauthConfigured: oauth.configured,
    oauthRedirectUri: oauth.redirectUri,
  });
}
