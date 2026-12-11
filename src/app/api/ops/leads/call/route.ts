import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server/auth";
import { loadState, saveState, withActivity } from "@/lib/server/store";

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

  const elevenKey = process.env.ELEVENLABS_API_KEY?.trim();
  const elevenAgent = process.env.ELEVENLABS_AGENT_ID?.trim();
  const elevenPhone = process.env.ELEVENLABS_PHONE_NUMBER_ID?.trim();
  const useElevenLabs = Boolean(elevenKey && elevenAgent && elevenPhone);
  const webhook = process.env.VOICE_AGENT_WEBHOOK_URL?.trim();

  if (!useElevenLabs && !webhook) {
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
  const started: Array<{ id: string; sid?: string; callSid?: string }> = [];
  const failed: Array<{ id: string; error: string }> = [];

  for (const lead of leads) {
    try {
      if (useElevenLabs) {
        const res = await fetch(
          "https://api.elevenlabs.io/v1/convai/twilio/outbound-call",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "xi-api-key": elevenKey as string,
            },
            body: JSON.stringify({
              agent_id: elevenAgent,
              agent_phone_number_id: elevenPhone,
              to_number: lead.ph,
            }),
            signal: AbortSignal.timeout(15_000),
          },
        );
        if (!res.ok) throw new Error(`elevenlabs ${res.status}`);
        const json = (await res.json()) as {
          conversation_id?: string;
          callSid?: string;
        };
        started.push({
          id: lead.id,
          sid: json.conversation_id,
          callSid: json.callSid,
        });
      } else {
        const res = await fetch(webhook as string, {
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
        started.push({ id: lead.id });
      }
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
      for (const item of started) {
        messages[item.id] = {
          ...messages[item.id],
          call: { status: "queued", at, sid: item.sid, callSid: item.callSid },
        };
      }
      return withActivity(
        { ...cur, messages },
        session.email,
        "ligacao_iniciada",
        `${started.length} chamadas`,
      );
    });
  }

  return NextResponse.json({
    ok: failed.length === 0,
    started: started.map((item) => item.id),
    failed,
    provider: useElevenLabs ? "elevenlabs" : "webhook",
    transferConfigured: Boolean(transferTo),
  });
}
