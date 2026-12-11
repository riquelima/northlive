import { NextResponse } from "next/server";
import type { ManualPaymentEntry } from "@/lib/north-live/types";
import { getServerSession } from "@/lib/server/auth";
import { saveState, withActivity } from "@/lib/server/store";

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      key?: string;
      entry?: ManualPaymentEntry | null;
    };
    const key = String(body.key || "").trim();
    if (!key) {
      return NextResponse.json({ error: "Chave da limpeza obrigatória." }, { status: 400 });
    }

    const updated = await saveState((cur) => {
      const nextPaid = { ...cur.paidManual };
      if (body.entry && body.entry.a) {
        nextPaid[key] = {
          a: Number(body.entry.a).toFixed(2),
          v: String(body.entry.v || "Zelle"),
          t: body.entry.t || Date.now(),
        };
      } else {
        delete nextPaid[key];
      }
      return withActivity(
        { ...cur, paidManual: nextPaid },
        session.email,
        body.entry?.a ? "pagamento" : "pagamento_removido",
        `${key}${body.entry?.a ? ` $${Number(body.entry.a).toFixed(2)}` : ""}`,
      );
    });

    return NextResponse.json({ ok: true, paidManual: updated.paidManual });
  } catch {
    return NextResponse.json({ error: "Erro ao salvar pagamento." }, { status: 400 });
  }
}
