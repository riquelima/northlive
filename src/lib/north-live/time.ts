export const ATLANTA_TZ = "America/New_York";

export interface ETDateParts {
  y: number;
  m: number;
  d: number;
  key: string; // MM/DD/YYYY
  min: number; // Minutes from midnight in Atlanta time
}

const etFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: ATLANTA_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const pad2 = (n: number): string => String(n).padStart(2, "0");

/** Converts an epoch millisecond timestamp to Atlanta (America/New_York) date parts. */
export function etParts(ms: number): ETDateParts {
  const parts: Record<string, string> = {};
  for (const part of etFormatter.formatToParts(new Date(ms))) {
    parts[part.type] = part.value;
  }
  const y = Number(parts.year);
  const m = Number(parts.month);
  const d = Number(parts.day);
  const hour = Number(parts.hour) % 24;
  const minute = Number(parts.minute);

  return {
    y,
    m,
    d,
    key: `${pad2(m)}/${pad2(d)}/${y}`,
    min: hour * 60 + minute,
  };
}

/** Adds `delta` calendar days to an ETDateParts date without DST drift. */
export function addDays(base: Pick<ETDateParts, "y" | "m" | "d">, delta: number): ETDateParts {
  const t = new Date(Date.UTC(base.y, base.m - 1, base.d + delta));
  const y = t.getUTCFullYear();
  const m = t.getUTCMonth() + 1;
  const d = t.getUTCDate();
  return {
    y,
    m,
    d,
    key: `${pad2(m)}/${pad2(d)}/${y}`,
    min: 0,
  };
}

/** Parses `MM/DD/YYYY` into ETDateParts. */
export function parseDayKey(key: string): ETDateParts {
  const y = Number(key.slice(6));
  const m = Number(key.slice(0, 2));
  const d = Number(key.slice(3, 5));
  return { y, m, d, key, min: 0 };
}

/** Converts `MM/DD/YYYY` to sortable YYYYMMDD integer. */
export function dayNumber(key: string): number {
  return Number(key.slice(6) + key.slice(0, 2) + key.slice(3, 5));
}

/** Formats a date as `YYYY/MM/DD` for Gmail `after:` / `before:` search queries. */
export function gmailQueryDate(day: Pick<ETDateParts, "y" | "m" | "d">): string {
  return `${day.y}/${pad2(day.m)}/${pad2(day.d)}`;
}

/** Parses `9:00 AM` or `10:30 PM` to minutes from midnight. */
export function toMinutes(timeStr: string | null | undefined): number | null {
  const match = /(\d{1,2}):(\d{2})\s*([AP]M)/i.exec(timeStr || "");
  if (!match) return null;
  let hours = Number(match[1]) % 12;
  if (/p/i.test(match[3])) hours += 12;
  return hours * 60 + Number(match[2]);
}

/** Formats minutes from midnight as `9:00am` / `10:30pm`. */
export function formatTime(min: number | null | undefined): string {
  if (min == null || Number.isNaN(min)) return "–";
  const rounded = Math.round(min);
  const hours24 = Math.floor(rounded / 60) % 24;
  const mins = rounded % 60;
  const ampm = hours24 >= 12 ? "pm" : "am";
  const hours12 = hours24 % 12 || 12;
  return `${hours12}:${pad2(mins)}${ampm}`;
}

/** Formats duration in minutes as `1h30` or `45 min`. */
export function formatDuration(min: number | null | undefined): string {
  if (min == null || min < 0 || Number.isNaN(min)) return "–";
  const total = Math.round(min);
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  return hours > 0 ? `${hours}h${pad2(mins)}` : `${mins} min`;
}

/** Extracts an approximate creation timestamp from a Gmail hex ID when `internalDate` is missing. */
export function fallbackTimestampFromGmailId(id: string): number {
  try {
    return Number(BigInt("0x" + id) >> 20n);
  } catch {
    return 0;
  }
}

const WEEKDAYS_PT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"] as const;

export function weekdayShort(day: Pick<ETDateParts, "y" | "m" | "d">): string {
  const idx = new Date(Date.UTC(day.y, day.m - 1, day.d)).getUTCDay();
  return WEEKDAYS_PT[idx];
}

export function weekdayIndex(day: Pick<ETDateParts, "y" | "m" | "d">): number {
  return new Date(Date.UTC(day.y, day.m - 1, day.d)).getUTCDay();
}

/** Formats `MM/DD/YYYY` as `DD/MM`. */
export function shortDate(key: string): string {
  return `${key.slice(3, 5)}/${key.slice(0, 2)}`;
}

/** Converts an Atlanta `MM/DD/YYYY` date and minute-of-day to exact UTC epoch milliseconds. */
export function epochET(dayKey: string, minuteOfDay: number | null): number {
  const d = parseDayKey(dayKey);
  const targetMin = minuteOfDay ?? 480;
  let guess = Date.UTC(d.y, d.m - 1, d.d) + targetMin * 60_000 + 5 * 3_600_000;
  for (let i = 0; i < 2; i++) {
    const actual = etParts(guess);
    const dayDiff = (dayNumber(dayKey) - dayNumber(actual.key)) * 1440;
    const minDiff = targetMin - actual.min;
    guess += (dayDiff + minDiff) * 60_000;
  }
  return guess;
}

/** Formats timestamp relative to Atlanta today (`hoje 9:15am`, `ontem 4:20pm`, `05/12 2:00pm`). */
export function relativeWhen(ms: number, nowMs: number = Date.now()): string {
  if (!ms || !Number.isFinite(ms)) return "–";
  if (Number.isNaN(new Date(ms).getTime())) return "–";
  const today = etParts(nowMs);
  const yesterday = addDays(today, -1);
  const target = etParts(ms);
  const label =
    target.key === today.key
      ? "hoje"
      : target.key === yesterday.key
        ? "ontem"
        : shortDate(target.key);
  return `${label} ${formatTime(target.min)}`;
}
