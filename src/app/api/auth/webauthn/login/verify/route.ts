import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  verifyAuthenticationResponse,
  type AuthenticationResponseJSON,
} from "@simplewebauthn/server";
import { setSessionCookie } from "@/lib/server/auth";
import { getRequestOrigin, isHttpsRequest } from "@/lib/server/origin";
import { loadManagedUsers } from "@/lib/server/store";
import {
  findCredential,
  updateCredentialCounter,
} from "@/lib/server/webauthn-store";

export const runtime = "nodejs";

const CHALLENGE_COOKIE = "nl_wa_challenge";

function secret(): string {
  return (
    process.env.SESSION_SECRET || "dev-only-fallback-change-in-env-local"
  );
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

async function userExists(email: string): Promise<boolean> {
  const adminEmail = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  if (email.toLowerCase() === adminEmail) return true;
  const users = await loadManagedUsers();
  return users.some((u) => u.email.toLowerCase() === email.toLowerCase());
}

export async function POST(request: Request) {
  const store = await cookies();
  const expectedChallenge = verifyChallenge(
    store.get(CHALLENGE_COOKIE)?.value,
  );
  if (!expectedChallenge) {
    return NextResponse.json(
      { error: "Sessão de login expirada. Tente de novo." },
      { status: 400 },
    );
  }

  let body: AuthenticationResponseJSON;
  try {
    body = (await request.json()) as AuthenticationResponseJSON;
  } catch {
    return NextResponse.json({ error: "Resposta inválida." }, { status: 400 });
  }

  const credentialId = String(body.id || "");
  const stored = credentialId ? await findCredential(credentialId) : null;
  if (!stored) {
    return NextResponse.json(
      { error: "Chave não encontrada neste aparelho." },
      { status: 401 },
    );
  }
  if (!(await userExists(stored.userEmail))) {
    return NextResponse.json(
      { error: "Usuário não existe mais." },
      { status: 401 },
    );
  }

  try {
    const verification = await verifyAuthenticationResponse({
      response: body,
      expectedChallenge,
      expectedOrigin: getRequestOrigin(request),
      expectedRPID: new URL(getRequestOrigin(request)).hostname,
      credential: {
        id: stored.id,
        publicKey: new Uint8Array(
          Buffer.from(stored.publicKey, "base64url"),
        ) as Uint8Array<ArrayBuffer>,
        counter: stored.counter,
        transports: stored.transports as never,
      },
      requireUserVerification: true,
    });
    if (!verification.verified) {
      return NextResponse.json(
        { error: "Biometria não conferiu." },
        { status: 401 },
      );
    }
    await updateCredentialCounter(
      stored.id,
      verification.authenticationInfo.newCounter,
    );
    store.delete(CHALLENGE_COOKIE);
    await setSessionCookie(
      { email: stored.userEmail, role: "admin" },
      { isHttps: isHttpsRequest(request) },
    );
    return NextResponse.json({
      ok: true,
      user: { email: stored.userEmail, role: "admin" as const },
    });
  } catch {
    return NextResponse.json(
      { error: "Não foi possível entrar com biometria." },
      { status: 401 },
    );
  }
}
