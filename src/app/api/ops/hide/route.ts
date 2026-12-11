import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server/auth";
import { saveState, withActivity } from "@/lib/server/store";

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { key?: string; hide?: boolean };
    const key = String(body.key || "").trim();
    if (!key) {
      return NextResponse.json({ error: "Chave da limpeza obrigatória." }, { status: 400 });
    }

    const updated = await saveState((cur) => {
      const nextHid = { ...cur.hiddenBookings };
      if (body.hide) {
        nextHid[key] = 1;
      } else if (nextHid[key] === 1) {
        delete nextHid[key];
      } else {
        nextHid[key] = -1;
      }
      return withActivity(
        { ...cur, hiddenBookings: nextHid },
        session.email,
        body.hide ? "ocultar" : "mostrar",
        key,
      );
    });

    return NextResponse.json({ ok: true, hiddenBookings: updated.hiddenBookings });
  } catch {
    return NextResponse.json({ error: "Erro ao atualizar visibilidade." }, { status: 400 });
  }
}
