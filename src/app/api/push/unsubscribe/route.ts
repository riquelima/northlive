import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server/auth";
import { deletePushSubscription } from "@/lib/server/store";

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { endpoint?: string };
    if (!body.endpoint) {
      return NextResponse.json({ error: "Endpoint obrigatório." }, { status: 400 });
    }
    await deletePushSubscription(body.endpoint);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Erro ao remover inscrição." }, { status: 400 });
  }
}
