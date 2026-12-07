import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { UserSession } from "@/lib/north-live/types";

export const SESSION_COOKIE_NAME = "nl_session";
export const OAUTH_STATE_COOKIE_NAME = "nl_oauth_state";
const SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000; // 365 days sliding session
const SESSION_RENEW_THRESHOLD_MS = 330 * 24 * 60 * 60 * 1000; // Renew if > 35 days elapsed
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

function getSessionSecret(overrideSecret?: string): string {
  return (
    overrideSecret ||
    process.env.SESSION_SECRET ||
    "dev-only-fallback-change-in-env-local"
  );
}

function safeEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a).digest();
  const hashB = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function signPayload(encodedPayload: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
}

export function createSessionToken(
  identity: { email: string; role: "admin" | "team" },
  overrideSecret?: string,
  ttlMs: number = SESSION_TTL_MS,
): string {
  const payload: UserSession = {
    email: identity.email,
    role: identity.role,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(encoded, getSessionSecret(overrideSecret));
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined | null,
  overrideSecret?: string,
): UserSession | null {
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".", 2);
  if (!encoded || !sig) return null;

  const expectedSig = signPayload(encoded, getSessionSecret(overrideSecret));
  if (!safeEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as UserSession;
    if (!parsed || !parsed.email || !parsed.role || typeof parsed.exp !== "number") {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function createOAuthStateToken(
  email: string,
  overrideSecret?: string,
  ttlMs: number = OAUTH_STATE_TTL_MS,
): string {
  const payload = {
    email,
    role: "admin" as const,
    nonce: crypto.randomBytes(12).toString("base64url"),
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(encoded, getSessionSecret(overrideSecret));
  return `${encoded}.${sig}`;
}

export function verifyOAuthStateToken(
  token: string | undefined | null,
  overrideSecret?: string,
): { email: string; role: "admin" } | null {
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".", 2);
  if (!encoded || !sig) return null;

  const expectedSig = signPayload(encoded, getSessionSecret(overrideSecret));
  if (!safeEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as { email?: string; role?: string; exp?: number };
    if (
      !parsed?.email ||
      parsed.role !== "admin" ||
      typeof parsed.exp !== "number" ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return { email: parsed.email, role: "admin" };
  } catch {
    return null;
  }
}

export interface CredentialEnv {
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD?: string;
  TEAM_PIN?: string;
  TEAM_PINS?: string;
  TEAM_TEST_PIN?: string;
}

function readTeamPins(env: Record<string, string | undefined>): string[] {
  const rawSources = [env.TEAM_PIN, env.TEAM_PINS, env.TEAM_TEST_PIN];
  const pins = new Set<string>();
  for (const src of rawSources) {
    if (!src) continue;
    for (const part of String(src).split(",")) {
      const trimmed = part.trim();
      if (trimmed) pins.add(trimmed);
    }
  }
  return [...pins];
}

export function verifyCredentials(
  emailInput: string,
  secretInput: string,
  env: Record<string, string | undefined> = process.env,
): { email: string; role: "admin" | "team" } | null {
  const normalizedEmail = String(emailInput || "").trim().toLowerCase();
  const secret = String(secretInput || "");
  if (!secret) return null;

  const adminEmail = String(env.ADMIN_EMAIL || "").trim().toLowerCase();
  const adminPassword = String(env.ADMIN_PASSWORD || "");

  if (
    adminEmail &&
    adminPassword &&
    safeEqual(normalizedEmail, adminEmail) &&
    safeEqual(secret, adminPassword)
  ) {
    return { email: adminEmail, role: "admin" };
  }

  const teamPins = readTeamPins(env);
  const trimmedSecret = secret.trim();
  if (
    teamPins.length > 0 &&
    (normalizedEmail === "equipe" ||
      normalizedEmail === "team" ||
      normalizedEmail === "equipe@northcleaningatl.com" ||
      normalizedEmail === "") &&
    teamPins.some((pin) => safeEqual(trimmedSecret, pin))
  ) {
    return { email: "equipe@northcleaningatl.com", role: "team" };
  }

  return null;
}

export async function getServerSession(): Promise<UserSession | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function setSessionCookie(
  identity: { email: string; role: "admin" | "team" },
  options: { isHttps?: boolean } = {},
): Promise<void> {
  const store = await cookies();
  const token = createSessionToken(identity);
  store.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: options.isHttps ?? false,
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export async function refreshSessionIfNeeded(
  session: UserSession,
  isHttps: boolean,
): Promise<void> {
  if (session.exp - Date.now() < SESSION_RENEW_THRESHOLD_MS) {
    await setSessionCookie(
      { email: session.email, role: session.role },
      { isHttps },
    );
  }
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE_NAME);
}
