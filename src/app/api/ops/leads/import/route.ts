import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server/auth";
import {
  buildLeads,
  detectColumns,
  mapColumnsWithAi,
  readSheets,
  type ColumnMap,
  type ImportedLead,
} from "@/lib/server/lead-import";
import { saveState, withActivity } from "@/lib/server/store";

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
    const sheets = readSheets(buffer, file.name);
    if (!sheets.length) {
      return NextResponse.json(
        { error: "Não encontrei uma linha de cabeçalho na planilha." },
        { status: 400 },
      );
    }

    const mapping: ColumnMap = {};
    let usedAi = false;
    let skipped = 0;
    const collected: ImportedLead[] = [];

    for (const sheet of sheets) {
      let sheetMapping = detectColumns(sheet.headers);
      if (!sheetMapping.phone && !usedAi) {
        const ai = await mapColumnsWithAi(sheet.headers);
        if (ai) {
          sheetMapping = { ...sheetMapping, ...ai };
          usedAi = true;
        }
      }
      if (!sheetMapping.phone) {
        skipped += sheet.rows.length;
        continue;
      }
      Object.assign(mapping, sheetMapping);
      const built = buildLeads(sheet, sheetMapping);
      collected.push(...built.leads);
      skipped += built.skipped;
    }

    const seen = new Set<string>();
    const leads = collected.filter((lead) => {
      if (seen.has(lead.phone)) {
        skipped++;
        return false;
      }
      seen.add(lead.phone);
      return true;
    });

    if (!mapping.phone) {
      return NextResponse.json(
        {
          error:
            "Não encontrei a coluna de telefone. Renomeie a coluna para Telefone / Phone e tente de novo.",
          headers: sheets.flatMap((sheet) => sheet.headers),
        },
        { status: 400 },
      );
    }

    if (!leads.length) {
      return NextResponse.json(
        {
          error: "Nenhum lead com telefone válido dos EUA foi encontrado.",
          skipped,
          headers: sheets.flatMap((sheet) => sheet.headers),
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
      return withActivity(
        { ...cur, messages },
        session.email,
        "leads_importados",
        `${leads.length} leads da planilha`,
      );
    });

    return NextResponse.json({
      ok: true,
      imported: leads.length,
      skipped,
      created,
      mapping,
      usedAi,
      headers: sheets.flatMap((sheet) => sheet.headers),
    });
  } catch {
    return NextResponse.json(
      { error: "Não foi possível ler a planilha." },
      { status: 400 },
    );
  }
}
