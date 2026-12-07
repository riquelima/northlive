import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server/auth";
import { saveState } from "@/lib/server/store";

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { map?: Record<string, string> };
    const cleanMap: Record<string, string> = {};
    for (const [k, v] of Object.entries(body.map || {})) {
      const name = String(k || "").trim();
      const team = String(v || "").trim().slice(0, 30);
      if (name && team) cleanMap[name] = team;
    }

    const updated = await saveState((cur) => ({ ...cur, teams: cleanMap }));
    return NextResponse.json({ ok: true, teams: updated.teams });
  } catch {
    return NextResponse.json({ error: "Erro ao salvar equipes." }, { status: 400 });
  }
}
