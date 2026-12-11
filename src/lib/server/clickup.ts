import type { ImportedLead } from "@/lib/server/lead-import";

export interface ClickUpLeadResult {
  empresa: string;
  ok: boolean;
  taskId?: string;
  error?: string;
}

interface ClickUpConfig {
  token: string;
  listId: string;
  status: string;
}

/**
 * Config da integração ClickUp (funil de leads). Sem token/lista definidos a
 * integração fica desligada e a rota responde 400 com instrução clara.
 */
export function readClickUpConfig(): ClickUpConfig | null {
  const token = (process.env.CLICKUP_TOKEN || "").trim();
  const listId = (process.env.CLICKUP_LEADS_LIST_ID || "").trim();
  const status = (process.env.CLICKUP_LEADS_STATUS || "novo lead").trim();
  if (!token || !listId) return null;
  return { token, listId, status };
}

export function isClickUpConfigured(): boolean {
  return Boolean(readClickUpConfig());
}

async function clickupFetch<T>(
  cfg: ClickUpConfig,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(`https://api.clickup.com/api/v2${path}`, {
    ...init,
    headers: {
      Authorization: cfg.token,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
    signal: init.signal ?? AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`ClickUp HTTP ${res.status}${detail ? `: ${detail.slice(0, 140)}` : ""}`);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

const fieldCache = new Map<string, Record<string, string>>();

async function loadFieldIds(cfg: ClickUpConfig): Promise<Record<string, string>> {
  const cached = fieldCache.get(cfg.listId);
  if (cached) return cached;
  const res = await clickupFetch<{ fields?: Array<{ id: string; name: string }> }>(
    cfg,
    `/list/${cfg.listId}/field`,
  ).catch(() => ({ fields: [] as Array<{ id: string; name: string }> }));
  const map: Record<string, string> = {};
  for (const field of res.fields || []) map[field.name] = field.id;
  fieldCache.set(cfg.listId, map);
  return map;
}

/**
 * Cria o cartão do lead no funil Vendas do ClickUp preenchendo só os campos
 * essenciais do card. Nunca lança: devolve o resultado por lead.
 */
export async function syncLeadToClickUp(lead: ImportedLead): Promise<ClickUpLeadResult> {
  const title = (lead.company || lead.name || "").trim();
  const cfg = readClickUpConfig();
  if (!cfg) {
    return { empresa: title, ok: false, error: "ClickUp não configurado no servidor." };
  }
  try {
    const fields = await loadFieldIds(cfg);
    const customFields: Array<{ id: string; value: unknown }> = [];
    const add = (name: string, value: unknown) => {
      if (value === undefined || value === null || value === "") return;
      if (!fields[name]) return;
      customFields.push({ id: fields[name], value });
    };
    add("Cliente", lead.name);
    add("Telefone", lead.phone);
    add("E-mail", lead.email);
    add("Cidade", lead.city);
    add("Serviço", lead.service);
    add("Origem do lead", "Planilha");

    const description = [
      lead.company && lead.company !== title ? `Empresa: ${lead.company}` : "",
      lead.notes ? `Observações: ${lead.notes}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const task = await clickupFetch<{ id?: string }>(cfg, `/list/${cfg.listId}/task`, {
      method: "POST",
      body: JSON.stringify({
        name: title,
        status: cfg.status,
        description,
        custom_fields: customFields,
      }),
    });
    return { empresa: title, ok: true, taskId: task.id };
  } catch (err) {
    return {
      empresa: title,
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao criar cartão no ClickUp.",
    };
  }
}
