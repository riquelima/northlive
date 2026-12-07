import { NextResponse } from "next/server";
import { setSessionCookie, verifyCredentials } from "@/lib/server/auth";
import { isHttpsRequest } from "@/lib/server/origin";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { email?: string; password?: string };
    const identity = verifyCredentials(body.email || "", body.password || "");
    if (!identity) {
      return NextResponse.json(
        { error: "E-mail ou senha inválidos." },
        { status: 401 },
      );
    }

    await setSessionCookie(identity, { isHttps: isHttpsRequest(request) });
    return NextResponse.json({ ok: true, user: identity });
  } catch {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  }
}
