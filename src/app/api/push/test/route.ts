import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server/auth";
import { dispatchPushNotifications } from "@/lib/server/push";
import { emitRealtimeEvent } from "@/lib/server/realtime";

export async function POST() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const payload = {
    title: "North Live · Alertas Ativos",
    body: "Notificações em tempo real configuradas com sucesso neste aparelho!",
    url: "/?tab=alertas",
    tag: `nl-test-${Date.now()}`,
  };

  emitRealtimeEvent("alert", payload.title);
  const res = await dispatchPushNotifications([payload]);
  return NextResponse.json({ ok: true, ...res });
}
