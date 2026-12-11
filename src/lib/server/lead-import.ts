import * as XLSX from "xlsx";

export interface ImportedLead {
  name: string;
  company?: string;
  phone: string; // E.164, e.g. +14045551234
  email?: string;
  city?: string;
  service?: string;
  notes?: string;
}

export type LeadField = keyof ImportedLead;
export type ColumnMap = Partial<Record<LeadField, string>>;

/** Header aliases, Portuguese and English. */
const HEADER_ALIASES: Record<LeadField, string[]> = {
  name: ["name", "nome", "contact", "contato", "customer", "cliente", "lead", "full name", "first name", "prospect"],
  company: ["company", "empresa", "business", "negocio", "organization", "organizacao", "account", "conta"],
  phone: ["phone", "telefone", "celular", "mobile", "whatsapp", "phone number", "telefone celular", "fone", "number", "numero", "tel"],
  email: ["email", "e-mail", "mail", "correio"],
  city: ["city", "cidade", "location", "localizacao", "address", "endereco", "state", "estado", "zip"],
  service: ["service", "servico", "interest", "interesse", "product", "produto", "job", "tipo de servico", "need", "necessidade", "segmento", "segment", "industry", "setor", "categoria"],
  notes: ["notes", "notas", "note", "observacao", "message", "mensagem", "comments", "comentarios", "description", "descricao"],
};

const FIELDS: LeadField[] = ["name", "company", "phone", "email", "city", "service", "notes"];

function normalizeHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** US phone to E.164. Accepts (404) 555-1234, 4045551234, +1 404 555 1234. */
export function normalizeUsPhone(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (!text) return null;
  // Excel sometimes drops the leading 1 or turns the number into 4.04555e+09.
  if (/^\d+(\.\d+)?e\+\d+$/i.test(text)) {
    const expanded = Number(text).toFixed(0);
    return normalizeUsPhone(expanded);
  }
  const digits = text
    .replace(/\s*(?:ext\.?|extension|x|ramal)\s*\d+\s*$/i, "")
    .replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (digits.length === 12 && digits.startsWith("01")) return `+${digits.slice(1)}`;
  return null;
}

export function detectColumns(headers: string[]): ColumnMap {
  // Empty headers (like "#") must never match: every alias includes "".
  const normalized = headers
    .map((h) => ({ raw: h, key: normalizeHeader(h) }))
    .filter((h) => h.key.length > 0);
  const map: ColumnMap = {};
  for (const field of FIELDS) {
    const aliases = HEADER_ALIASES[field];
    const exact = normalized.find((h) => aliases.includes(h.key));
    if (exact) {
      map[field] = exact.raw;
      continue;
    }
    const partial = normalized.find(
      (h) =>
        h.key.length >= 3 &&
        aliases.some(
          (alias) =>
            h.key.includes(alias) ||
            (alias.length >= 4 && h.key.length >= 4 && alias.includes(h.key)),
        ),
    );
    if (partial) map[field] = partial.raw;
  }
  return map;
}

export interface SheetData {
  headers: string[];
  rows: string[][];
}

function headerScore(row: unknown[]): number {
  const cells = row.map((cell) => normalizeHeader(String(cell ?? "")));
  let score = 0;
  for (const field of FIELDS) {
    for (const cell of cells) {
      if (!cell) continue;
      for (const alias of HEADER_ALIASES[field]) {
        if (cell === alias) score += 3;
        else if (
          cell.length >= 4 &&
          alias.length >= 4 &&
          (cell.includes(alias) || alias.includes(cell))
        ) {
          score += 1;
        }
      }
    }
  }
  return score;
}

/**
 * Reads every sheet that contains a recognizable header row. Header detection
 * skips title/instruction rows, so sheets that start with a note still work.
 */
export function readSheets(buffer: Buffer, filename: string): SheetData[] {
  const isText = /\.(csv|tsv|txt)$/i.test(filename);
  const workbook = isText
    ? XLSX.read(buffer.toString("utf8"), { type: "string", raw: false })
    : XLSX.read(buffer, { type: "buffer" });

  const sheets: SheetData[] = [];
  for (const sheetName of workbook.SheetNames) {
    const matrix = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
      header: 1,
      raw: false,
      defval: "",
    }) as unknown[][];
    const nonEmpty = matrix.filter((row) =>
      (row || []).some((cell) => String(cell ?? "").trim() !== ""),
    );
    if (!nonEmpty.length) continue;

    let headerIndex = -1;
    let bestScore = 0;
    for (let i = 0; i < Math.min(nonEmpty.length, 25); i++) {
      const score = headerScore(nonEmpty[i] || []);
      if (score > bestScore) {
        bestScore = score;
        headerIndex = i;
      }
    }
    if (headerIndex < 0 || bestScore < 3) continue;

    const headers = (nonEmpty[headerIndex] || []).map((cell) =>
      String(cell ?? "").trim(),
    );
    let end = headers.length;
    while (end > 0 && !headers[end - 1]) end--;
    const trimmed = headers.slice(0, end);
    const rows = nonEmpty
      .slice(headerIndex + 1)
      .map((row) => trimmed.map((_, idx) => String((row || [])[idx] ?? "").trim()));
    sheets.push({ headers: trimmed, rows });
  }
  return sheets;
}

/** First readable sheet, kept for callers that only need one. */
export function readSheet(buffer: Buffer, filename: string): SheetData {
  return readSheets(buffer, filename)[0] || { headers: [], rows: [] };
}

export interface BuildLeadsResult {
  leads: ImportedLead[];
  skipped: number;
  mapping: ColumnMap;
}

export function buildLeads(
  sheet: SheetData,
  mapping: ColumnMap,
): BuildLeadsResult {
  const indexOf = (field: LeadField): number => {
    const header = mapping[field];
    return header ? sheet.headers.indexOf(header) : -1;
  };
  const indexes: Partial<Record<LeadField, number>> = {};
  for (const field of FIELDS) indexes[field] = indexOf(field);

  const seen = new Set<string>();
  const leads: ImportedLead[] = [];
  let skipped = 0;

  for (const row of sheet.rows) {
    const value = (field: LeadField): string => {
      const idx = indexes[field];
      return idx != null && idx >= 0 ? row[idx] || "" : "";
    };
    const phone = normalizeUsPhone(value("phone"));
    if (!phone || seen.has(phone)) {
      skipped++;
      continue;
    }
    seen.add(phone);
    const name = value("name") || value("company") || "Lead";
    leads.push({
      name,
      company: value("company") || undefined,
      phone,
      email: value("email") || undefined,
      city: value("city") || undefined,
      service: value("service") || undefined,
      notes: value("notes") || undefined,
    });
  }

  return { leads, skipped, mapping };
}

function extractJson(text: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fenced) return fenced[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  return start >= 0 && end > start ? text.slice(start, end + 1) : text;
}

/**
 * Optional AI assist for spreadsheets with unusual headers. Uses the
 * SubQ model by default; only runs when the endpoint and key are set.
 */
export async function mapColumnsWithAi(headers: string[]): Promise<ColumnMap | null> {
  const base = process.env.LEAD_PARSER_BASE_URL?.trim();
  const key = process.env.LEAD_PARSER_API_KEY?.trim();
  const model = process.env.LEAD_PARSER_MODEL?.trim() || "subq-savant-1.4-free";
  if (!base || !key || headers.length === 0) return null;

  const prompt = [
    "You map spreadsheet columns for a cleaning company lead list.",
    "Return ONLY a JSON object whose keys are among: name, company, phone, email, city, service, notes.",
    "Each value must be one of the exact header strings below, or omit the key when no header fits.",
    `Headers: ${JSON.stringify(headers)}`,
  ].join("\n");

  try {
    const res = await fetch(`${base.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
        // The opencode gateway uses this to route a request; other
        // OpenAI-compatible providers simply ignore it.
        "x-opencode-session": `northlive-${crypto.randomUUID()}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        messages: [{ role: "user", content: prompt }],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content;
    if (!content) return null;
    const parsed = JSON.parse(extractJson(content)) as Record<string, unknown>;
    const mapping: ColumnMap = {};
    for (const field of FIELDS) {
      const value = parsed[field];
      if (typeof value === "string" && headers.includes(value)) {
        mapping[field] = value;
      }
    }
    return Object.keys(mapping).length ? mapping : null;
  } catch {
    return null;
  }
}
