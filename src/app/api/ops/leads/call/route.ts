import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server/auth";
import { loadState, saveState } from "@/lib/server/store";

export const runtime = "nodejs";

const MAX_LEADS_PER_CALL = 25;

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json(
      { error: "Apenas o administrador pode iniciar ligações." },
      { status: 403 },
    );
  }

  const webhook = process.env.VOICE_AGENT_WEBHOOK_URL?.trim();
  if (!webhook) {
    return NextResponse.json(
      {
        error:
          "Ligação ainda não configurada. Falta conectar o serviço de voz (Twilio + agente).",
        code: "VOICE_NOT_CONFIGURED",
      },
      { status: 501 },
    );
  }

  let body: { ids?: unknown };
  try {
    body = (await request.json()) as { ids?: unknown };
  } catch {
    return NextResponse.json({ error: "Payload inválido." }, { status: 400 });
  }

  const ids = Array.isArray(body.ids)
    ? body.ids
        .filter((id): id is string => typeof id === "string" && id.length > 0)
        .slice(0, MAX_LEADS_PER_CALL)
    : [];
  if (!ids.length) {
    return NextResponse.json(
      { error: "Selecione ao menos um lead." },
      { status: 400 },
    );
  }

  const state = await loadState();
  const leads = ids
    .map((id) => state.messages[id])
    .filter((msg) => msg && msg.k === "lead" && msg.ph);

  if (!leads.length) {
    return NextResponse.json(
      { error: "Nenhum lead com telefone entre os selecionados." },
      { status: 404 },
    );
  }

  const transferTo = process.env.ADMIN_TRANSFER_PHONE?.trim() || null;
  const token = process.env.VOICE_AGENT_TOKEN?.trim();
  const started: string[] = [];
  const failed: Array<{ id: string; error: string }> = [];

  for (const lead of leads) {
    try {
      const res = await fetch(webhook, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          lead: {
            id: lead.id,
            name: lead.cu,
            phone: lead.ph,
            context: lead.d,
          },
          transferTo,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`webhook ${res.status}`);
      started.push(lead.id);
    } catch (err) {
      failed.push({
        id: lead.id,
        error: err instanceof Error ? err.message : "erro desconhecido",
      });
    }
  }

  if (started.length) {
    const at = Date.now();
    await saveState((cur) => {
      const messages = { ...cur.messages };
      for (const id of started) {
        messages[id] = { ...messages[id], call: { status: "queued", at } };
      }
      return { ...cur, messages };
    });
  }

  return NextResponse.json({
    ok: failed.length === 0,
    started,
    failed,
    transferConfigured: Boolean(transferTo),
  });
}
