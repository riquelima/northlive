import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  generateAuthenticationOptions,
  type AuthenticatorTransport,
} from "@simplewebauthn/server";
import { isHttpsRequest } from "@/lib/server/origin";
import { listCredentials } from "@/lib/server/webauthn-store";

export const runtime = "nodejs";

const CHALLENGE_COOKIE = "nl_wa_challenge";
const CHALLENGE_TTL_MS = 10 * 60 * 1000;

function secret(): string {
  return (
    process.env.SESSION_SECRET || "dev-only-fallback-change-in-env-local"
  );
}

function signChallenge(challenge: string): string {
  const payload = Buffer.from(
    JSON.stringify({ c: challenge, exp: Date.now() + CHALLENGE_TTL_MS }),
    "utf8",
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", secret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export async function POST(request: Request) {
  const rpID = new URL(request.url).hostname;
  const credentials = await listCredentials();
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
    allowCredentials: credentials.map((c) => ({
      id: c.id,
      type: "public-key" as const,
      transports: (c.transports || []) as AuthenticatorTransport[],
    })),
  });
  const store = await cookies();
  store.set(CHALLENGE_COOKIE, signChallenge(options.challenge), {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsRequest(request),
    path: "/",
    maxAge: Math.floor(CHALLENGE_TTL_MS / 1000),
  });
  return NextResponse.json(options);
}
