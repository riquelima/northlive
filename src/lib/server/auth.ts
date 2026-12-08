import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { UserSession } from "@/lib/north-live/types";
import { loadManagedUsers } from "./store";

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
}

export function verifyAdminCredentials(
  emailInput: string,
  secretInput: string,
  env: Record<string, string | undefined> = process.env,
): { email: string; role: "admin" } | null {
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

  return null;
}

const PASSWORD_SCHEME = "scrypt";

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, 64);
  return `${PASSWORD_SCHEME}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = String(stored || "").split("$");
  if (scheme !== PASSWORD_SCHEME || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  if (expected.length === 0) return false;
  const actual = crypto.scryptSync(
    String(password),
    Buffer.from(saltHex, "hex"),
    expected.length,
  );
  return crypto.timingSafeEqual(actual, expected);
}

export async function authenticateUser(
  emailInput: string,
  passwordInput: string,
): Promise<{ email: string; role: "admin" | "team" } | null> {
  const admin = verifyAdminCredentials(emailInput, passwordInput);
  if (admin) return admin;

  const email = String(emailInput || "").trim().toLowerCase();
  const password = String(passwordInput || "");
  if (!email || !password) return null;

  const users = await loadManagedUsers();
  const user = users.find((u) => u.email === email);
  if (!user || !verifyPassword(password, user.passwordHash)) return null;
  // Managed accounts never get the admin role, so only ADMIN_EMAIL can reach
  // the Gmail integration (even if an older record was stored as admin).
  return { email: user.email, role: "team" };
}

export async function getServerSession(): Promise<UserSession | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySessionToken(token);
  if (!session) return null;

  const adminEmail = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  if (session.email.toLowerCase() !== adminEmail) {
    const users = await loadManagedUsers();
    const user = users.find((u) => u.email === session.email.toLowerCase());
    if (!user) return null;
    // Only the configured ADMIN_EMAIL keeps the admin role; every managed
    // account is a team account regardless of what was stored previously.
    if (session.role !== "team") return { ...session, role: "team" };
  }

  return session;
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
