export interface UazapiSendResult {
  configured: boolean;
  ok: boolean;
  messageId?: string;
  error?: string;
}

function readUazapiConfig() {
  const baseUrl = (process.env.UAZAPI_URL || "").trim().replace(/\/+$/, "");
  const token = (process.env.UAZAPI_TOKEN || "").trim();
  const groupId = (process.env.UAZAPI_WHATSAPP_GROUP_ID || "").trim();
  return { baseUrl, token, groupId };
}

/**
 * Returns true when UAZAPI WhatsApp group integration is configured.
 */
export function isUazapiConfigured(): boolean {
  const { baseUrl, token, groupId } = readUazapiConfig();
  return Boolean(baseUrl && token && groupId);
}

/**
 * Formats an admin notice into a WhatsApp message matching the North Cleaning group template.
 */
export function formatWhatsAppNoticeText(title: string, message: string): string {
  const cleanTitle = title.trim();
  const cleanMessage = message.trim();
  if (!cleanTitle || cleanTitle === "Aviso da North Cleaning") {
    return `📢 *Aviso da North Cleaning*\n\n${cleanMessage}`;
  }
  return `📢 *${cleanTitle}*\n\n${cleanMessage}`;
}

/**
 * Sends a text message to the configured North Cleaning WhatsApp group via UAZAPI.
 * Never throws; logs outcome cleanly without exposing credentials.
 */
export async function sendWhatsAppGroupMessage(input: {
  title?: string;
  message: string;
}): Promise<UazapiSendResult> {
  const { baseUrl, token, groupId } = readUazapiConfig();
  if (!baseUrl || !token || !groupId) {
    console.warn("[uazapi] UAZAPI env vars missing", {
      hasUrl: Boolean(baseUrl),
      hasToken: Boolean(token),
      hasGroupId: Boolean(groupId),
    });
    return {
      configured: false,
      ok: false,
      error: "UAZAPI não configurado no servidor.",
    };
  }

  const text = formatWhatsAppNoticeText(input.title || "", input.message);

  try {
    const res = await fetch(`${baseUrl}/send/text`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "User-Agent": "NorthLive/1.0",
        token,
      },
      body: JSON.stringify({
        number: groupId,
        text,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    const rawText = await res.text().catch(() => "");
    let parsed: Record<string, unknown> | null = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        parsed = null;
      }
    }

    const apiError =
      (parsed && typeof parsed.error === "string" && parsed.error) ||
      (parsed && typeof parsed.message === "string" && typeof parsed.code === "number" && parsed.code >= 400
        ? parsed.message
        : "");

    if (!res.ok || apiError) {
      const errorMsg = `UAZAPI HTTP ${res.status}${apiError ? `: ${apiError}` : rawText ? `: ${rawText.slice(0, 140)}` : ""}`;
      console.error("[uazapi] send/text failed", { status: res.status, groupId, errorMsg });
      return {
        configured: true,
        ok: false,
        error: errorMsg,
      };
    }

    const messageId =
      (parsed && typeof parsed.messageid === "string" && parsed.messageid) ||
      (parsed && typeof parsed.id === "string" && parsed.id) ||
      undefined;

    console.info("[uazapi] send/text delivered", { status: res.status, groupId, messageId });
    return { configured: true, ok: true, ...(messageId ? { messageId } : {}) };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "Erro ao enviar no WhatsApp via UAZAPI.";
    console.error("[uazapi] send/text exception", { groupId, errorMsg });
    return {
      configured: true,
      ok: false,
      error: errorMsg,
    };
  }
}
