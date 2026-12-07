export interface UazapiSendResult {
  configured: boolean;
  ok: boolean;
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
 * Never throws; returns structured delivery status so push/in-app dispatch stays resilient.
 */
export async function sendWhatsAppGroupMessage(input: {
  title?: string;
  message: string;
}): Promise<UazapiSendResult> {
  const { baseUrl, token, groupId } = readUazapiConfig();
  if (!baseUrl || !token || !groupId) {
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
        token,
      },
      body: JSON.stringify({
        number: groupId,
        text,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      return {
        configured: true,
        ok: false,
        error: `UAZAPI HTTP ${res.status}${detail ? `: ${detail.slice(0, 140)}` : ""}`,
      };
    }

    return { configured: true, ok: true };
  } catch (err) {
    return {
      configured: true,
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao enviar no WhatsApp via UAZAPI.",
    };
  }
}
