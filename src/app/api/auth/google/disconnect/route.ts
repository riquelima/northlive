import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server/auth";
import { disconnectGmail } from "@/lib/server/gmail-sync";

export async function POST() {
  const session = await getServerSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Acesso restrito ao administrador." }, { status: 403 });
  }

  await disconnectGmail();
  return NextResponse.json({ ok: true });
}
