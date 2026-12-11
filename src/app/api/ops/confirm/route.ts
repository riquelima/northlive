import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server/auth";
import { saveState, withActivity } from "@/lib/server/store";
import type { BookingConfirmationStatus } from "@/lib/north-live/types";

const KEY_RX = /^.+\|\d{2}\/\d{2}\/\d{4}$/;
const STATUSES = new Set(["pending", "confirmed", "cancelled"]);

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { key?: string; status?: string };
    const key = String(body.key || "").trim();
    const status = String(body.status || "");
    if (!KEY_RX.test(key)) {
      return NextResponse.json(
        { error: "Chave da reserva inválida." },
        { status: 400 },
      );
    }
    if (!STATUSES.has(status)) {
      return NextResponse.json({ error: "Status inválido." }, { status: 400 });
    }

    const updated = await saveState((cur) => {
      const next = { ...cur.confirmations };
      if (status === "pending") {
        delete next[key];
      } else {
        next[key] = {
          status: status as BookingConfirmationStatus,
          by: session.email,
          at: Date.now(),
        };
      }
      return withActivity(
        { ...cur, confirmations: next },
        session.email,
        "confirmacao",
        `${key} -> ${status}`,
      );
    });

    return NextResponse.json({
      ok: true,
      key,
      status,
      confirmation: updated.confirmations[key] ?? null,
    });
  } catch {
    return NextResponse.json(
      { error: "Erro ao atualizar confirmação." },
      { status: 400 },
    );
  }
}
