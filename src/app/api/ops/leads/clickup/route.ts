import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server/auth";
import { isClickUpConfigured, syncLeadToClickUp } from "@/lib/server/clickup";
import type { ImportedLead } from "@/lib/server/lead-import";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BATCH = 10;

/**
 * Envia um lote de leads importados para o funil Vendas do ClickUp.
 * O cliente chama em lotes de até 10 para caber no tempo da função.
 */
export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Acesso restrito ao admin." }, { status: 403 });
  }
  if (!isClickUpConfigured()) {
    return NextResponse.json(
      {
        error:
          "Integração com o ClickUp não configurada no servidor (CLICKUP_TOKEN e CLICKUP_LEADS_LIST_ID).",
      },
      { status: 400 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as { leads?: ImportedLead[] };
  const leads = (Array.isArray(body.leads) ? body.leads : [])
    .filter((lead) => lead && (lead.company || lead.name) && lead.phone)
    .slice(0, MAX_BATCH);
  if (!leads.length) {
    return NextResponse.json({ error: "Nenhum lead válido para enviar." }, { status: 400 });
  }

  const results = [];
  for (const lead of leads) {
    results.push(await syncLeadToClickUp(lead));
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  return NextResponse.json({
    ok: true,
    synced: results.filter((result) => result.ok).length,
    failed: results.filter((result) => !result.ok).length,
    results,
  });
}
