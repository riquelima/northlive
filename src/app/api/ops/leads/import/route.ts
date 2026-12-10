import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server/auth";
import {
  buildLeads,
  detectColumns,
  mapColumnsWithAi,
  readSheet,
} from "@/lib/server/lead-import";
import { saveState } from "@/lib/server/store";

export const runtime = "nodejs";

const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json(
      { error: "Apenas o administrador pode importar leads." },
      { status: 403 },
    );
  }

  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Envie um arquivo de planilha (CSV, XLSX ou XLS)." },
        { status: 400 },
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "A planilha deve ter no máximo 5 MB." },
        { status: 400 },
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const sheet = readSheet(buffer, file.name);
    if (!sheet.headers.length) {
      return NextResponse.json({ error: "A planilha está vazia." }, { status: 400 });
    }

    let mapping = detectColumns(sheet.headers);
    let usedAi = false;
    if (!mapping.phone) {
      const ai = await mapColumnsWithAi(sheet.headers);
      if (ai) {
        mapping = { ...mapping, ...ai };
        usedAi = true;
      }
    }
    if (!mapping.phone) {
      return NextResponse.json(
        {
          error:
            "Não encontrei a coluna de telefone. Renomeie a coluna para Telefone / Phone e tente de novo.",
          headers: sheet.headers,
        },
        { status: 400 },
      );
    }

    const { leads, skipped, mapping: usedMapping } = buildLeads(sheet, mapping);
    if (!leads.length) {
      return NextResponse.json(
        {
          error: "Nenhum lead com telefone válido dos EUA foi encontrado.",
          skipped,
          headers: sheet.headers,
        },
        { status: 400 },
      );
    }

    const now = Date.now();
    const created: string[] = [];
    await saveState((cur) => {
      const messages = { ...cur.messages };
      leads.forEach((lead, index) => {
        const id = `lead-import-${now}-${index}`;
        created.push(id);
        messages[id] = {
          id,
          t: now,
          k: "lead",
          s: `Lead importado${lead.service ? ` · ${lead.service}` : ""}`,
          cu: lead.name,
          who: "Planilha",
          d: [
            lead.company,
            lead.phone,
            lead.city,
            lead.service,
            lead.notes,
          ]
            .filter(Boolean)
            .join(" · "),
          ph: lead.phone,
          full: 1,
        };
      });
      return { ...cur, messages };
    });

    return NextResponse.json({
      ok: true,
      imported: leads.length,
      skipped,
      created,
      mapping: usedMapping,
      usedAi,
      headers: sheet.headers,
    });
  } catch {
    return NextResponse.json(
      { error: "Não foi possível ler a planilha." },
      { status: 400 },
    );
  }
}
