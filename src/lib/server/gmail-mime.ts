import type { RawEmailInput } from "@/lib/north-live/types";

interface GmailHeader {
  name?: string;
  value?: string;
}

interface GmailBody {
  data?: string;
}

interface GmailPart {
  mimeType?: string;
  headers?: GmailHeader[];
  body?: GmailBody;
  parts?: GmailPart[];
}

export interface GmailApiMessageResource {
  id: string;
  internalDate?: string;
  snippet?: string;
  payload?: GmailPart;
}

function decodeBase64Url(data: string | undefined): string {
  if (!data) return "";
  const base64 = data.replace(/-/g, "+").replace(/_/g, "/");
  const pad = base64.length % 4;
  const padded = pad ? base64 + "=".repeat(4 - pad) : base64;
  return Buffer.from(padded, "base64").toString("utf8");
}

function collectBodies(
  part: GmailPart | undefined,
  acc: { plain: string[]; html: string[] },
): void {
  if (!part) return;
  const mime = (part.mimeType || "").toLowerCase();
  if (mime === "text/plain" && part.body?.data) {
    acc.plain.push(decodeBase64Url(part.body.data));
  } else if (mime === "text/html" && part.body?.data) {
    acc.html.push(decodeBase64Url(part.body.data));
  } else if (part.body?.data && !part.parts?.length) {
    acc.plain.push(decodeBase64Url(part.body.data));
  }

  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      collectBodies(child, acc);
    }
  }
}

export function extractGmailMessageContent(
  resource: GmailApiMessageResource,
): RawEmailInput {
  const headers = resource.payload?.headers || [];
  const getHeader = (target: string): string => {
    const found = headers.find(
      (h) => (h.name || "").toLowerCase() === target.toLowerCase(),
    );
    return found?.value || "";
  };

  const bodies = { plain: [] as string[], html: [] as string[] };
  collectBodies(resource.payload, bodies);

  const internalMs = resource.internalDate
    ? Number(resource.internalDate)
    : undefined;

  const plain = bodies.plain.join("\n").trim();
  const html = bodies.html.join("\n").trim();

  return {
    id: resource.id,
    subject: getHeader("Subject"),
    from: getHeader("From"),
    internalDateMs:
      internalMs && Number.isFinite(internalMs) ? internalMs : undefined,
    plainBody: plain || (!html ? resource.snippet || "" : ""),
    htmlBody: html || null,
  };
}
