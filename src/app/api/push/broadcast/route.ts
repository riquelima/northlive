import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { withAnnouncementIcon } from "@/lib/north-live/notification-copy";
import type { ParsedMessage } from "@/lib/north-live/types";
import { getServerSession } from "@/lib/server/auth";
import { dispatchPushNotifications } from "@/lib/server/push";
import { emitRealtimeEvent } from "@/lib/server/realtime";
import { saveState, withActivity } from "@/lib/server/store";
import { sendWhatsAppGroupMessage } from "@/lib/server/uazapi";

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json(
      { error: "Apenas o administrador pode enviar comunicados." },
      { status: 403 },
    );
  }

  try {
    const body = (await request.json()) as {
      title?: string;
      message?: string;
      audience?: "team" | "all";
    };

    const message = String(body.message || "").trim().slice(0, 300);
    if (!message) {
      return NextResponse.json(
        { error: "Digite a mensagem da notificação antes de enviar." },
        { status: 400 },
      );
    }

    const title =
      String(body.title || "").trim().slice(0, 80) || "Aviso da North Cleaning";
    const pushTitle = withAnnouncementIcon(title);
    const audience = body.audience === "team" ? "team" : "all";
    const now = Date.now();
    const noticeId = `notice-${now}-${crypto.randomBytes(3).toString("hex")}`;

    const noticeMsg: ParsedMessage = {
      id: noticeId,
      t: now,
      k: "notice",
      s: title,
      cu: title,
      d: message,
      who: session.email,
    };

    await saveState((cur) =>
      withActivity(
        {
          ...cur,
          messages: {
            ...cur.messages,
            [noticeId]: noticeMsg,
          },
        },
        session.email,
        "aviso_enviado",
        title,
      ),
    );

    emitRealtimeEvent("alert", title);

    const [pushRes, whatsappRes] = await Promise.all([
      dispatchPushNotifications([
        {
          title: pushTitle,
          body: message,
          url: "/?tab=alertas",
          tag: noticeId,
        },
      ]),
      sendWhatsAppGroupMessage({ title, message }),
    ]);

    console.info("[push/broadcast] dispatched", {
      id: noticeId,
      audience,
      pushSent: pushRes.sent,
      pushFailed: pushRes.failed,
      whatsappConfigured: whatsappRes.configured,
      whatsappOk: whatsappRes.ok,
      whatsappError: whatsappRes.error || null,
    });

    return NextResponse.json({
      ok: true,
      id: noticeId,
      audience,
      ...pushRes,
      whatsapp: whatsappRes,
    });
  } catch {
    return NextResponse.json(
      { error: "Não foi possível enviar a notificação." },
      { status: 400 },
    );
  }
}
