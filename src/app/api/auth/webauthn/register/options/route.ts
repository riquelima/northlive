import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticatorTransport,
} from "@simplewebauthn/server";
import { getServerSession, setSessionCookie } from "@/lib/server/auth";
import { getRequestOrigin, isHttpsRequest } from "@/lib/server/origin";
import {
  findCredential,
  listCredentials,
  saveCredential,
  updateCredentialCounter,
  deleteCredentialsForEmail,
} from "@/lib/server/webauthn-store";
import { loadManagedUsers } from "@/lib/server/store";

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

function verifyChallenge(token: string | undefined): string | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = crypto
    .createHmac("sha256", secret())
    .update(payload)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { c?: string; exp?: number };
    if (!data.c || !data.exp || Date.now() > data.exp) return null;
    return data.c;
  } catch {
    return null;
  }
}

async function setChallengeCookie(challenge: string, isHttps: boolean) {
  const store = await cookies();
  store.set(CHALLENGE_COOKIE, signChallenge(challenge), {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: Math.floor(CHALLENGE_TTL_MS / 1000),
  });
}

async function readChallenge(): Promise<string | null> {
  const store = await cookies();
  return verifyChallenge(store.get(CHALLENGE_COOKIE)?.value);
}

function rpIdFor(request: Request): string {
  return new URL(getRequestOrigin(request)).hostname;
}

function userHandleFor(email: string): Uint8Array<ArrayBuffer> {
  const handle = new Uint8Array(32);
  handle.set(crypto.createHash("sha256").update(email).digest());
  return handle;
}

async function userExists(email: string): Promise<boolean> {
  const adminEmail = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  if (email.toLowerCase() === adminEmail) return true;
  const users = await loadManagedUsers();
  return users.some((u) => u.email.toLowerCase() === email.toLowerCase());
}

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  const rpID = rpIdFor(request);
  const existing = await listCredentials(session.email);
  const options = await generateRegistrationOptions({
    rpName: "North Live",
    rpID,
    userName: session.email,
    userDisplayName: session.email,
    userID: userHandleFor(session.email) as Uint8Array<ArrayBuffer>,
    attestationType: "none",
    excludeCredentials: existing.map((c) => ({
      id: c.id,
      type: "public-key" as const,
      transports: (c.transports || []) as AuthenticatorTransport[],
    })),
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "preferred",
    },
  });
  await setChallengeCookie(options.challenge, isHttpsRequest(request));
  return NextResponse.json(options);
}
