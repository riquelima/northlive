import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server/auth";
import {
  deleteCredentialsForEmail,
  listCredentials,
} from "@/lib/server/webauthn-store";

export const runtime = "nodejs";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  const mine = await listCredentials(session.email);
  return NextResponse.json({
    credentials: mine.map((c) => ({
      id: c.id,
      createdAt: c.createdAt,
      transports: c.transports || [],
    })),
  });
}

export async function DELETE() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  await deleteCredentialsForEmail(session.email);
  return NextResponse.json({ ok: true });
}
