import { NextResponse } from "next/server";
import type { RecurringRule } from "@/lib/north-live/types";
import { getServerSession } from "@/lib/server/auth";
import { saveState, withActivity } from "@/lib/server/store";

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Acesso restrito ao administrador." }, { status: 403 });
  }

  try {
    const body = (await request.json()) as { items?: RecurringRule[] };
    const items = (body.items || [])
      .filter(
        (r) =>
          r &&
          typeof r.cu === "string" &&
          r.cu.trim() &&
          typeof r.wd === "number" &&
          r.wd >= 0 &&
          r.wd <= 6 &&
          typeof r.st === "number" &&
          r.st >= 0 &&
          r.st < 1440,
      )
      .map((r) => ({
        id: r.id || `rec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        cu: r.cu.trim(),
        wd: r.wd,
        st: r.st,
        en: r.en ?? null,
        pr: r.pr?.trim() || undefined,
        ad: r.ad?.trim() || undefined,
        sv: r.sv?.trim() || undefined,
      }));

    const updated = await saveState((cur) =>
      withActivity({ ...cur, recurring: items }, session.email, "recorrentes", `${items.length} regras`),
    );
    return NextResponse.json({ ok: true, recurring: updated.recurring });
  } catch {
    return NextResponse.json({ error: "Erro ao salvar recorrentes." }, { status: 400 });
  }
}
