import { fallbackTimestampFromGmailId, formatTime, shortDate, toMinutes } from "./time.ts";
import type { MessageKind, ParsedBooking, ParsedMessage, RawEmailInput } from "./types.ts";

export const PARSER_VERSION = 2;

export const STATUS_EVENT_KINDS = new Set<MessageKind>([
  "otw",
  "noOtw",
  "noIn",
  "in",
  "out",
]);

const BOOKING_LABELS = [
  "Booking Id",
  "Customer Name",
  "Customer Phone",
  "Customer Email",
  "Date",
  "Location",
  "Apt",
  "Industry",
  "Service",
  "Frequency",
  "Home Size (In Sq Ft)",
  "Bedrooms",
  "Bathrooms",
  "Floor",
  "Extras",
  "Professional(s)",
  "Length",
  "Override Provider Time",
  "Payment Summary",
  "Payment Method",
  "Card Last 4 Digits",
  "Service Total",
  "Frequency Discount",
  "Coupon Discount",
  "Adjusted Amount",
  "Convenience fee",
  "Discounted Total",
  "TOTAL",
  "FUTURE VISITS",
  "Adjustment Note",
  "Additional Info:",
  "STEP 7",
  "Special Instructions",
  "Additional Information",
  "To view",
  "Go To Dashboard",
  "Go To Booking",
  "Thanks for using",
] as const;

const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const STOP_PATTERN = BOOKING_LABELS.map(escapeRegex).join("|");
const DATE_TIME_RX =
  /(\d\d\/\d\d\/\d{4})\s+(\d{1,2}:\d\d\s*[AP]M)(?:\s*-\s*(\d{1,2}:\d\d\s*[AP]M))?/i;

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

/**
 * Converts HTML email content into structured plain text, keeping table columns
 * separated by ` | ` so Booking Koala modification tables parse cleanly.
 */
export function htmlToPlainText(html: string): string {
  if (!html) return "";
  const cleaned = html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<\/t[dh]\s*>\s*<t[dh][^>]*>/gi, " | ")
    .replace(/<\/tr\s*>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|h[1-6]|table|section)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  return decodeHtmlEntities(cleaned)
    .split("\n")
    .map((line) => line.replace(/[ \t\r]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function stripForwardPrefixes(subject: string): string {
  let clean = String(subject || "").trim();
  while (/^(enc|fwd?|fw|rv|tr)\s*:\s*/i.test(clean)) {
    clean = clean.replace(/^(enc|fwd?|fw|rv|tr)\s*:\s*/i, "");
  }
  return clean;
}

export function classifyPaymentSubject(
  subject: string,
): { k: "rcv" | "dep" | "ref"; src: "Square" | "Venmo" | "Zelle" | "BILL"; amt: string; cu: string } | null {
  const t = stripForwardPrefixes(subject);
  let m: RegExpExecArray | null;

  if ((m = /^\$([\d,]+\.\d\d) payment received from (.+)$/i.exec(t))) {
    return { k: "rcv", src: "Square", amt: `$${m[1]}`, cu: m[2].trim() };
  }
  if ((m = /^\$([\d,]+\.\d\d) payment received$/i.exec(t))) {
    return { k: "rcv", src: "Square", amt: `$${m[1]}`, cu: "" };
  }
  if ((m = /^Square has sent you \$([\d,]+\.\d\d)/i.exec(t))) {
    return { k: "dep", src: "Square", amt: `$${m[1]}`, cu: "Square → banco" };
  }
  if ((m = /^(.+?) paid you \$([\d,]+\.\d\d)/i.exec(t))) {
    return { k: "rcv", src: "Venmo", amt: `$${m[2]}`, cu: m[1].trim() };
  }
  if ((m = /^(.+?) paid \$([\d,]+\.\d\d) to your Venmo/i.exec(t))) {
    return { k: "rcv", src: "Venmo", amt: `$${m[2]}`, cu: m[1].trim() };
  }
  if ((m = /^(?:BofA:\s*)?(.+?)\s+sent you\s+\$([\d,]+\.\d\d)/i.exec(t))) {
    return { k: "rcv", src: "Zelle", amt: `$${m[2]}`, cu: m[1].trim() };
  }
  if ((m = /^(.+?)\s+sent you a payment(?:\s+arriving\b.*)?$/i.exec(t))) {
    return { k: "rcv", src: "BILL", amt: "", cu: m[1].trim() };
  }
  if ((m = /refund for \$([\d,]+\.\d\d)/i.exec(t))) {
    return { k: "ref", src: "Square", amt: `$${m[1]}`, cu: "" };
  }
  return null;
}

export function classifyBookingKoalaSubject(subject: string): {
  k: MessageKind;
  who?: string;
  bid?: string;
} {
  const s = String(subject || "");
  let m: RegExpExecArray | null;

  if ((m = /^(.+?) has clicked .On the Way. for booking #(\d+)/i.exec(s))) {
    return { k: "otw", who: m[1], bid: m[2] };
  }
  if ((m = /did not click .On the Way. for booking #(\d+)/i.exec(s))) {
    return { k: "noOtw", bid: m[1] };
  }
  if ((m = /^No provider clocked in for booking #(\d+)/i.exec(s))) {
    return { k: "noIn", bid: m[1] };
  }
  if ((m = /^(.+?) has clocked in for booking #(\d+)/i.exec(s))) {
    return { k: "in", who: m[1], bid: m[2] };
  }
  if ((m = /^(.+?) has clocked out for booking #(\d+)/i.exec(s))) {
    return { k: "out", who: m[1], bid: m[2] };
  }
  if (/coming up soon/i.test(s)) return { k: "rem" };
  if ((m = /booking #(\d+) has been moved to the unassigned/i.exec(s))) {
    return { k: "movu", bid: m[1] };
  }
  if ((m = /booking #(\d+) was modified in the unassigned/i.exec(s))) {
    return { k: "mod", bid: m[1] };
  }
  if (/unassigned/i.test(s)) return { k: "unas" };
  if (/new booking/i.test(s)) return { k: "newb" };
  if (/wants to cancel|cancel\w* request|request\w* to cancel/i.test(s)) {
    return { k: "creq" };
  }
  if (/was cancel+ed|booking cancel+ed|has been cancel+ed/i.test(s)) {
    return { k: "canc" };
  }
  if (/modified/i.test(s)) return { k: "mod" };
  if (/postpone/i.test(s)) return { k: "post" };
  if (/requested to change schedule/i.test(s)) return { k: "sreq" };
  if (/credit card was declined|card.*declined/i.test(s)) return { k: "decl" };
  if (/declined/i.test(s)) return { k: "bdec" };
  if (/new card/i.test(s)) return { k: "card" };
  if ((m = /cash\/check reminder for booking #(\d+)/i.exec(s))) {
    return { k: "cash", bid: m[1] };
  }
  if (/money needs to be collected/i.test(s)) return { k: "money" };
  if (/\btip\b/i.test(s)) return { k: "tip" };
  if (/invoice/i.test(s)) return { k: "inv" };
  if (/sync|signed up|sign up|upgrade plan/i.test(s)) return { k: "sys" };
  if ((m = /review for booking #(\d+)/i.exec(s))) {
    return { k: "rev", bid: m[1] };
  }
  if (/new review/i.test(s)) return { k: "rev" };
  if (/poor rating|rating dropped/i.test(s)) return { k: "low" };
  if (/accepted a booking/i.test(s)) return { k: "acc" };
  if ((m = /checklist was completed for booking #(\d+)/i.exec(s))) {
    return { k: "chk", bid: m[1] };
  }
  if (/lead/i.test(s)) return { k: "lead" };
  if (/deactivate/i.test(s)) return { k: "deact" };
  if (/payment|charge|refund|paid/i.test(s)) return { k: "pay" };
  return { k: "other" };
}

function extractField(flatText: string, label: string): string {
  const rx = new RegExp(
    `(?:^|\\s)${escapeRegex(label)} (.+?)(?= (?:${STOP_PATTERN})(?:\\s|$)|$)`,
  );
  const match = rx.exec(flatText);
  return match ? match[1].trim() : "";
}

function flattenBody(body: string): string {
  return (body || "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\S+/g, " ")
    .replace(/[|#*]/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function parseBookingFields(flatText: string): ParsedBooking | null {
  const idMatch = extractField(flatText, "Booking Id").match(/\d+/);
  const id = idMatch ? idMatch[0] : "";
  if (!id) return null;

  const dm = DATE_TIME_RX.exec(extractField(flatText, "Date"));
  const loc = extractField(flatText, "Location");
  const apt = extractField(flatText, "Apt");

  const rawTotal = extractField(flatText, "TOTAL");
  const totalMatch = /\$[\d,]+(?:\.\d{2})?/.exec(rawTotal);

  return {
    id,
    cu: extractField(flatText, "Customer Name"),
    ph: extractField(flatText, "Customer Phone"),
    day: dm ? dm[1] : "",
    st: dm ? toMinutes(dm[2]) : null,
    en: dm && dm[3] ? toMinutes(dm[3]) : null,
    ad: loc + (apt && !loc.includes(apt) ? ` apt ${apt}` : ""),
    sv: extractField(flatText, "Service"),
    fq: extractField(flatText, "Frequency"),
    pr: extractField(flatText, "Professional(s)")
      .split(/\s*,\s*/)
      .filter(Boolean),
    to: totalMatch ? totalMatch[0] : rawTotal,
    pm: extractField(flatText, "Payment Method"),
  };
}

function parseTableRows(body: string): Record<string, string[]> {
  const rows: Record<string, string[]> = {};
  for (const line of String(body || "").split("\n")) {
    const cols = line
      .split("|")
      .map((x) => x.trim())
      .filter(Boolean);
    if (cols.length >= 2) {
      rows[cols[0]] = cols.slice(1);
    }
  }
  return rows;
}

const MOD_SKIP_KEYS = new Set([
  "Id",
  "Date",
  "Customer Name",
  "Booking Address",
  "Date & Time",
  "Professional(s)",
  "Booking Details",
  "Booking Modifications",
  "---",
]);

/** Parses a Gmail message into a structured `ParsedMessage` for schedule/payment processing. */
export function parseMessage(input: RawEmailInput): ParsedMessage {
  const timestamp = input.internalDateMs ?? fallbackTimestampFromGmailId(input.id);
  const payClass = classifyPaymentSubject(input.subject);

  if (payClass) {
    const rawPayBody =
      input.htmlBody && input.htmlBody.trim().length > 0
        ? htmlToPlainText(input.htmlBody)
        : input.plainBody || "";
    const bodyAmt =
      !payClass.amt && rawPayBody
        ? (/\$[\d,]+\.\d\d/.exec(rawPayBody)?.[0] ?? "")
        : "";
    return {
      id: input.id,
      t: timestamp,
      k: payClass.k,
      s: String(input.subject || "").slice(0, 160),
      cu: payClass.cu,
      amt: payClass.amt || bodyAmt,
      d: payClass.src,
      full: 1,
      pv: PARSER_VERSION,
    };
  }

  const rawTextPre =
    input.htmlBody && input.htmlBody.trim().length > 0
      ? htmlToPlainText(input.htmlBody)
      : input.plainBody && input.plainBody.trim().length > 0
        ? input.plainBody
        : null;
  const subjClean = stripForwardPrefixes(input.subject);

  const googleReviewMatch = /^(.+?)\s+fez uma avalia[çc][ãa]o\b/i.exec(subjClean);
  if (googleReviewMatch || /businessprofile-noreply@google\.com/i.test(input.from || "")) {
    const flat = rawTextPre ? flattenBody(rawTextPre) : "";
    const starMatch = /(\d(?:\.\d)?)\s*(?:\/\s*5|estrelas?|stars?)/i.exec(flat);
    const rt = starMatch ? Number(starMatch[1]) : 5;
    return {
      id: input.id,
      t: timestamp,
      k: rt < 4 ? "low" : "rev",
      s: String(input.subject || "").slice(0, 160),
      cu: (googleReviewMatch?.[1] || "Cliente Google").trim(),
      who: "Google Business Profile",
      rt,
      d: flat.replace(/^.*?nova avalia[çc][ãa]o\s*/i, "").slice(0, 260),
      full: rawTextPre ? 1 : undefined,
      pv: PARSER_VERSION,
    };
  }

  if (
    /thumbtack\.com|awexpress\.google\.com/i.test(input.from || "") ||
    /new direct lead|potential customer'?s new request|submitted a lead/i.test(subjClean)
  ) {
    const flat = rawTextPre ? flattenBody(rawTextPre) : "";
    const isGoogleLsa =
      /awexpress\.google\.com/i.test(input.from || "") ||
      /potential customer/i.test(subjClean);
    const thumbName = /New direct lead!?\s*(.+)$/i.exec(subjClean)?.[1]?.trim();
    const bkName = extractField(flat, "Customer Name") || extractField(flat, "Name");
    const cuName = thumbName || bkName || (isGoogleLsa ? "Lead Google Local Services" : "Novo Lead");
    const sourceLabel = isGoogleLsa
      ? "Google Local Services"
      : /thumbtack/i.test(input.from || subjClean + flat)
        ? "Thumbtack"
        : "Booking Koala";
    const summaryText = flat
      .replace(/Local Services By Google/gi, "")
      .replace(/Your Customer ID:\s*[\d-]+/gi, "")
      .replace(/profile icon/gi, "")
      .trim()
      .slice(0, 240);
    return {
      id: input.id,
      t: timestamp,
      k: "lead",
      s: String(input.subject || "").slice(0, 160),
      cu: cuName,
      who: sourceLabel,
      d: summaryText || sourceLabel,
      full: rawTextPre ? 1 : undefined,
      pv: PARSER_VERSION,
    };
  }

  const cls = classifyBookingKoalaSubject(input.subject);
  const result: ParsedMessage = {
    id: input.id,
    t: timestamp,
    k: cls.k,
    s: String(input.subject || "").slice(0, 160),
    pv: PARSER_VERSION,
  };
  if (cls.who) result.who = cls.who;
  if (cls.bid) result.bid = cls.bid;

  const rawBody =
    input.htmlBody && input.htmlBody.trim().length > 0
      ? htmlToPlainText(input.htmlBody)
      : input.plainBody && input.plainBody.trim().length > 0
        ? input.plainBody
        : null;

  if (rawBody == null) {
    return result;
  }

  result.full = 1;
  const flatText = flattenBody(rawBody);
  const intro =
    (/Hi North Cleaning ATL,?\s*(.+?)(?= Booking Details| Booking Summary| Review Details| To view|$)/.exec(
      flatText,
    ) || [])[1] || "";

  if (
    cls.k === "mod" &&
    (/Booking Modifications/.test(flatText) || /(?:^|\n)Id\s*\|/i.test(rawBody))
  ) {
    const table = parseTableRows(rawBody);
    const bid = (table["Id"] || [])[0] || cls.bid;
    const dm = DATE_TIME_RX.exec((table["Date"] || [])[0] || "");
    if (bid && dm) {
      result.bid = bid;
      result.bk = {
        id: bid,
        cu: (table["Customer Name"] || [])[0] || "",
        ph: "",
        day: dm[1],
        st: toMinutes(dm[2]),
        en: dm[3] ? toMinutes(dm[3]) : null,
        ad: (table["Booking Address"] || [])[0] || "",
        sv: "",
        fq: "",
        pr: [],
        to: "",
        pm: "",
      };

      const dt = table["Date & Time"];
      if (dt && dt[1]) {
        const pm = DATE_TIME_RX.exec(dt[1]);
        if (pm) {
          result.prev = pm[1];
          result.pst = toMinutes(pm[2]);
        }
      }

      const pr = table["Professional(s)"];
      if (pr && pr[0]) {
        result.bk.pr = pr[0].split(/\s*,\s*/).filter(Boolean);
      }

      const diffParts: string[] = [];
      if (dt) diffParts.push(`Data: ${dt[0]}${dt[1] ? ` (antes ${dt[1]})` : ""}`);
      if (pr) diffParts.push(`Cleaner: ${pr[0]}${pr[1] ? ` (antes ${pr[1]})` : ""}`);

      for (const [key, val] of Object.entries(table)) {
        if (
          !MOD_SKIP_KEYS.has(key) &&
          val.length >= 2 &&
          !/^-+$/.test(key) &&
          !/Hi North|To view|Thanks/.test(key)
        ) {
          diffParts.push(`${key}: ${val[0]} (antes ${val[1]})`);
        }
      }
      result.d = diffParts.join(" · ").slice(0, 260);
    }
  } else {
    const bk = parseBookingFields(flatText);
    if (bk) {
      result.bk = bk;
      result.bid = result.bid || bk.id;
    }
  }

  if (cls.k === "rev") {
    const ratingMatch = /Rating (\d(?:\.\d)?)\s*\/\s*5/.exec(flatText);
    result.rt = ratingMatch ? Number(ratingMatch[1]) : null;
    result.cu = (/Customer (.+?) Provider/.exec(flatText) || [])[1] || "";
    result.who =
      (/Provider\(s\) (.+?)(?= Review | Comment| Feedback| To view|$)/.exec(flatText) || [])[1] ||
      "";
    const commentSlice = flatText.split("Provider(s)")[1] || "";
    const commentMatch = /(?:Review|Comment|Feedback)s? (.+?)(?= To view|$)/.exec(commentSlice);
    if (commentMatch) {
      result.d = commentMatch[1].slice(0, 300);
    }
    delete result.bk;
  }

  if (cls.k === "decl") {
    result.cu = (/(.+?)'s credit card/.exec(intro) || [])[1] || "";
  }
  if (cls.k === "post") {
    result.cu = (/customer (.+?) has postponed/i.exec(intro) || [])[1] || "";
    result.next = (/Next service is on (\d\d\/\d\d\/\d{4})/.exec(flatText) || [])[1] || "";
    result.d = `Próxima limpeza: ${result.next ? shortDate(result.next) : "?"}`;
  }
  if (cls.k === "card") {
    result.cu = (/added by (.+?) from/.exec(flatText) || [])[1] || "";
    const l4 = (/are (\d{4})/.exec(flatText) || [])[1];
    if (l4) result.d = `Final do cartão ${l4}`;
  }
  if (["tip", "pay", "money", "inv"].includes(cls.k)) {
    const amt = /\$[\d,]+\.\d\d/.exec(flatText);
    if (amt) result.amt = amt[0];
  }
  if (!result.d && !STATUS_EVENT_KINDS.has(cls.k) && !["rem", "rev"].includes(cls.k)) {
    result.d = (intro || flatText).slice(0, 220);
  }
  if (!result.cu && result.bk) {
    result.cu = result.bk.cu;
  }
  if (
    result.bk &&
    result.bk.day &&
    !["rem", "newb", "unas", "movu", "mod", "canc"].includes(cls.k) &&
    !STATUS_EVENT_KINDS.has(cls.k)
  ) {
    result.d = `${result.d ? `${result.d} · ` : ""}Limpeza de ${shortDate(result.bk.day)} ${formatTime(result.bk.st)}`;
  }

  return result;
}
