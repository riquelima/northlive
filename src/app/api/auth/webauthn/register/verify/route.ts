import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  verifyRegistrationResponse,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { getServerSession } from "@/lib/server/auth";
import { getRequestOrigin } from "@/lib/server/origin";
import { saveCredential } from "@/lib/server/webauthn-store";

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

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const store = await cookies();
  const expectedChallenge = verifyChallenge(
    store.get(CHALLENGE_COOKIE)?.value,
  );
  if (!expectedChallenge) {
    return NextResponse.json(
      { error: "Sessão de registro expirada. Tente de novo." },
      { status: 400 },
    );
  }

  let body: RegistrationResponseJSON;
  try {
    body = (await request.json()) as RegistrationResponseJSON;
  } catch {
    return NextResponse.json({ error: "Resposta inválida." }, { status: 400 });
  }

  try {
    const verification = await verifyRegistrationResponse({
      response: body,
      expectedChallenge,
      expectedOrigin: getRequestOrigin(request),
      expectedRPID: new URL(getRequestOrigin(request)).hostname,
      requireUserVerification: false,
    });
    if (!verification.verified || !verification.registrationInfo) {
      return NextResponse.json(
        { error: "Não foi possível verificar a chave." },
        { status: 400 },
      );
    }
    const { credential } = verification.registrationInfo;
    await saveCredential({
      id: Buffer.from(credential.id).toString("base64url"),
      userEmail: session.email,
      publicKey: Buffer.from(credential.publicKey).toString("base64url"),
      counter: credential.counter || 0,
      transports: body.response?.transports,
      createdAt: Date.now(),
    });
    store.delete(CHALLENGE_COOKIE);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "O registro da chave falhou neste aparelho/navegador." },
      { status: 400 },
    );
  }
}
