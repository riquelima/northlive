import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server/auth";
import { saveManualRefreshToken, syncGmail } from "@/lib/server/gmail-sync";

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Acesso restrito ao administrador." }, { status: 403 });
  }

  try {
    const body = (await request.json()) as { refreshToken?: string };
    const tokenRecord = await saveManualRefreshToken(body.refreshToken || "");
    const syncResult = await syncGmail({ full: true });
    return NextResponse.json({
      ok: true,
      email: tokenRecord.email,
      synced: syncResult.synced,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Falha ao salvar token.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
