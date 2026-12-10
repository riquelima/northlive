import { STATUS_EVENT_KINDS } from "./email-parser";
import {
  addDays,
  dayNumber,
  epochET,
  etParts,
  formatTime,
  parseDayKey,
  shortDate,
  weekdayIndex,
  type ETDateParts,
} from "./time";
import type {
  AlertItem,
  CleaningStatus,
  ComputedStatus,
  LeadItem,
  ManualPaymentEntry,
  MessageKind,
  ParsedBooking,
  ParsedMessage,
  PaymentMatchResult,
  ProviderProgress,
  RecurringRule,
  ScheduledBooking,
  StatusEvent,
} from "./types";

export const STATUS_META: Record<
  CleaningStatus,
  { label: string; colorVar: string; hex: string }
> = {
  sched: { label: "Agendada", colorVar: "--sched", hex: "#64748B" },
  warn: { label: "Sem On the way", colorVar: "--warn", hex: "#E2701A" },
  otw: { label: "A caminho", colorVar: "--otw", hex: "#C99700" },
  clean: { label: "Limpando", colorVar: "--clean", hex: "#0A7A92" },
  done: { label: "Finalizada", colorVar: "--done", hex: "#1F9D5A" },
  late: { label: "Atrasada", colorVar: "--late", hex: "#D93636" },
  nodata: { label: "Sem registro", colorVar: "--sched", hex: "#64748B" },
};

export const ALERT_KIND_META: Partial<
  Record<MessageKind, { label: string; tab: "a" | "p" | "r"; hex: string }>
> = {
  newb: { label: "Reserva nova", tab: "a", hex: "#1F9D5A" },
  unas: { label: "Sem profissional", tab: "a", hex: "#E2701A" },
  movu: { label: "Foi para sem profissional", tab: "a", hex: "#E2701A" },
  mod: { label: "Reagendada / modificada", tab: "a", hex: "#E2701A" },
  post: { label: "Adiada pelo cliente", tab: "a", hex: "#E2701A" },
  canc: { label: "Cancelada", tab: "a", hex: "#D93636" },
  creq: { label: "Cliente quer cancelar", tab: "a", hex: "#D93636" },
  sreq: { label: "Pedido de mudança de horário", tab: "a", hex: "#E2701A" },
  noOtw: { label: "Não marcou On the way", tab: "a", hex: "#D93636" },
  noIn: { label: "Ninguém fez clock in", tab: "a", hex: "#D93636" },
  bdec: { label: "Profissional recusou", tab: "a", hex: "#D93636" },
  acc: { label: "Profissional aceitou", tab: "a", hex: "#1F9D5A" },
  chk: { label: "Checklist concluído", tab: "a", hex: "#1F9D5A" },
  deact: { label: "Cliente quer desativar conta", tab: "a", hex: "#D93636" },
  sys: { label: "Aviso do sistema", tab: "a", hex: "#64748B" },
  other: { label: "Outro aviso", tab: "a", hex: "#64748B" },
  decl: { label: "Cartão recusado", tab: "p", hex: "#D93636" },
  card: { label: "Cartão novo", tab: "p", hex: "#1F9D5A" },
  cash: { label: "Dinheiro/cheque", tab: "p", hex: "#E2701A" },
  money: { label: "Dinheiro a cobrar", tab: "p", hex: "#D93636" },
  tip: { label: "Gorjeta", tab: "p", hex: "#1F9D5A" },
  inv: { label: "Fatura", tab: "p", hex: "#0A7A92" },
  pay: { label: "Pagamento", tab: "p", hex: "#0A7A92" },
  rcv: { label: "Pagamento recebido", tab: "p", hex: "#1F9D5A" },
  dep: { label: "Depósito na conta", tab: "p", hex: "#0A7A92" },
  ref: { label: "Reembolso", tab: "p", hex: "#D93636" },
  rev: { label: "Review", tab: "r", hex: "#C99700" },
  low: { label: "Nota baixa", tab: "r", hex: "#D93636" },
  notice: { label: "Aviso da Administração", tab: "a", hex: "#0EC0E0" },
};

export const CRITICAL_ALERT_KINDS = new Set<MessageKind>([
  "canc",
  "creq",
  "noIn",
  "unas",
  "movu",
  "decl",
  "money",
  "bdec",
  "deact",
  "notice",
]);

/** Fixed weekly slots seeded per Anna's conversation for Naturalbody SPA. */
export const DEFAULT_RECURRING_RULES: RecurringRule[] = [
  { id: "spa-mon-9pm", cu: "Naturalbody SPA", wd: 1, st: 21 * 60, en: 22 * 60 },
  { id: "spa-mon-10pm", cu: "Naturalbody SPA", wd: 1, st: 22 * 60, en: 23 * 60 },
  { id: "spa-tue-9pm", cu: "Naturalbody SPA", wd: 2, st: 21 * 60, en: 22 * 60 },
  { id: "spa-tue-10pm", cu: "Naturalbody SPA", wd: 2, st: 22 * 60, en: 23 * 60 },
  { id: "spa-wed-9pm", cu: "Naturalbody SPA", wd: 3, st: 21 * 60, en: 22 * 60 },
];

export const normalizeName = (s: string | null | undefined): string =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Best-effort display name for a lead email ("N. O.", "C. H.", …). */
export function leadDisplayName(msg: Pick<ParsedMessage, "cu" | "s" | "d">): string {
  const text = `${msg.s || ""} ${msg.d || ""}`;
  const match =
    /(?:Customer\s+)?([A-ZÀ-Ý][\wÀ-ÿ'.-]*(?:\s+[A-ZÀ-Ý][\wÀ-ÿ'.-]*){0,2})\s+(?:is looking for|needs)\b/.exec(
      text,
    );
  if (match) {
    const name = match[1].replace(/^Customer\s+/i, "").trim();
    if (name && !/^(great fit|new lead)$/i.test(name)) return name;
  }
  return msg.cu?.trim() || "Lead";
}

export const bookingKey = (id: string, day: string): string => `${id}|${day}`;

export function fqToIntervalDays(fq: string | null | undefined): number {
  const s = String(fq || "").toLowerCase();
  if (!s || s.includes("one-time") || s.includes("one time")) return 0;
  if (s.includes("biweekly") || s.includes("bi-weekly") || s.includes("every 2 week")) return 14;
  if (s.includes("weekly") || s.includes("every week")) return 7;
  const m = /every\s+(\d+)\s+week|(\d+)\s+weeks?/i.exec(s);
  if (m) return Number(m[1] || m[2]) * 7;
  return 0;
}

function dayToUtcMs(day: string): number {
  const p = parseDayKey(day);
  return Date.UTC(p.y, p.m - 1, p.d);
}

function samePersonOrLoc(
  a: { cu?: string; ph?: string; ad?: string },
  b: { cu?: string; ph?: string; ad?: string },
): boolean {
  const ca = normalizeName(a.cu);
  const cb = normalizeName(b.cu);
  if (ca && cb && ca === cb) return true;
  const pa = String(a.ph || "").replace(/\D/g, "");
  const pb = String(b.ph || "").replace(/\D/g, "");
  if (pa.length >= 7 && pa === pb) return true;
  const aa = String(a.ad || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .trim()
    .slice(0, 16);
  const ab = String(b.ad || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .trim()
    .slice(0, 16);
  if (aa.length >= 8 && aa === ab) return true;
  return false;
}

export interface BuiltSchedule {
  O: Record<string, ScheduledBooking>;
  EV: StatusEvent[];
  AL: AlertItem[];
  LD: LeadItem[];
}

export function buildSchedule(
  messagesInput: ParsedMessage[] | Record<string, ParsedMessage>,
  recurringRules: RecurringRule[] = DEFAULT_RECURRING_RULES,
  nowMs: number = Date.now(),
): BuiltSchedule {
  const messages = (
    Array.isArray(messagesInput) ? messagesInput : Object.values(messagesInput)
  ).sort((a, b) => a.t - b.t);

  const O: Record<string, ScheduledBooking> = {};
  const EV: StatusEvent[] = [];
  const AL: AlertItem[] = [];
  const LD: LeadItem[] = [];

  const upsertBooking = (
    bk: Partial<ParsedBooking> & { id: string; day: string },
    keepGone: boolean,
    confirmTs = 0,
  ): ScheduledBooking | null => {
    if (!bk || !bk.id || !bk.day) return null;
    const k = bookingKey(bk.id, bk.day);
    const existing: ScheduledBooking = O[k] || {
      k,
      id: bk.id,
      day: bk.day,
      st: bk.st ?? null,
      en: bk.en ?? null,
      cu: bk.cu || "",
    };
    if (confirmTs) existing.cf = Math.max(existing.cf || 0, confirmTs);
    for (const [field, val] of Object.entries(bk)) {
      if (val !== "" && val != null && !(Array.isArray(val) && val.length === 0)) {
        const cleanVal =
          field === "to" && typeof val === "string"
            ? (/\$[\d,]+(?:\.\d{2})?/.exec(val)?.[0] ?? val)
            : val;
        (existing as unknown as Record<string, unknown>)[field] = cleanVal;
      }
    }
    if (!keepGone) {
      delete existing.gone;
      delete existing.why;
    }
    O[k] = existing;
    return existing;
  };

  for (const msg of messages) {
    if (msg.k === "mod" && msg.bk) {
      let carry: Partial<ScheduledBooking> = {};
      if (msg.prev && msg.prev !== msg.bk.day) {
        const prevKey = bookingKey(msg.bk.id, msg.prev);
        const prevObj = O[prevKey];
        if (prevObj) {
          carry = { ...prevObj };
          delete carry.k;
          delete carry.gone;
          delete carry.why;
          delete carry.day;
          delete carry.st;
          delete carry.en;
          prevObj.gone = "moved";
          prevObj.why = `Reagendada para ${shortDate(msg.bk.day)} ${formatTime(msg.bk.st)}`;
        } else {
          O[prevKey] = {
            k: prevKey,
            id: msg.bk.id,
            day: msg.prev,
            st: msg.pst ?? null,
            en: null,
            cu: msg.bk.cu,
            ad: msg.bk.ad,
            gone: "moved",
            why: `Reagendada para ${shortDate(msg.bk.day)} ${formatTime(msg.bk.st)}`,
          };
        }
      }
      const updated = upsertBooking({ ...carry, ...msg.bk }, false, msg.t);
      if (updated) {
        if (msg.bk.pr && msg.bk.pr.length > 0) {
          updated.pr = msg.bk.pr;
          delete updated.unas;
        } else if (/unassigned/i.test(msg.s)) {
          updated.pr = [];
          updated.unas = 1;
        }
      }
    } else if (msg.k === "canc" && msg.bk) {
      const canceled = upsertBooking(msg.bk, true);
      if (canceled) {
        canceled.gone = "cx";
        canceled.why = "Cancelada";
      }
    } else if (msg.k === "post" && msg.cu) {
      const fromDay = dayNumber(etParts(msg.t).key);
      const toDay = msg.next ? dayNumber(msg.next) : 0;
      for (const obj of Object.values(O)) {
        if (
          !obj.gone &&
          String(obj.cu).toLowerCase() === msg.cu.toLowerCase() &&
          dayNumber(obj.day) >= fromDay &&
          (!toDay || dayNumber(obj.day) < toDay)
        ) {
          obj.gone = "post";
          obj.why = `Adiada pelo cliente${msg.next ? ` para ${shortDate(msg.next)}` : ""}`;
        }
      }
    } else if (msg.bk && !["rev", "low"].includes(msg.k)) {
      const isConfirming = ["rem", "newb", "unas", "movu", "otw", "in", "out"].includes(msg.k);
      const keepGone =
        STATUS_EVENT_KINDS.has(msg.k) ||
        ["cash", "decl", "card", "noOtw", "noIn", "chk"].includes(msg.k);
      const obj = upsertBooking(msg.bk, keepGone, isConfirming ? msg.t : 0);
      if (obj) {
        if (msg.k === "unas" || msg.k === "movu") {
          obj.pr = [];
          obj.unas = 1;
        } else if (obj.pr && obj.pr.length > 0) {
          delete obj.unas;
        }
      }
    }

    if (STATUS_EVENT_KINDS.has(msg.k) && msg.bid) {
      EV.push({
        b: msg.bid,
        day: (msg.bk && msg.bk.day) || etParts(msg.t).key,
        k: msg.k as StatusEvent["k"],
        w: msg.who || "",
        t: msg.t,
      });
    }

    if (ALERT_KIND_META[msg.k]) {
      AL.push({
        id: msg.id,
        t: msg.t,
        k: msg.k,
        cu: msg.cu || "",
        w: msg.who || "",
        b: msg.bid || "",
        d: msg.d || "",
        rt: msg.rt,
        amt: msg.amt || "",
        day: msg.bk?.day,
        st: msg.bk?.st,
        sv: msg.bk?.sv,
        pr: msg.bk?.pr,
        prev: msg.prev,
        pst: msg.pst,
        next: msg.next,
      });
    }

    if (msg.k === "lead") {
      LD.push({
        id: msg.id,
        t: msg.t,
        cu: leadDisplayName(msg),
        who: msg.who || "",
        d: msg.d || "",
        s: msg.s || "",
        ph: msg.ph,
        call: msg.call,
      });
    }
  }

  // Propagate live status pings as confirmations so active today bookings never vanish
  for (const ev of EV) {
    if (["otw", "in", "out"].includes(ev.k)) {
      const obj = O[bookingKey(ev.b, ev.day)];
      if (obj) obj.cf = Math.max(obj.cf || 0, ev.t);
    }
  }

  // Generate fixed recurring slots (Naturalbody SPA, etc.) when not yet replaced by real email
  const today = etParts(nowMs);
  const existingReal = Object.values(O);
  for (let offset = 0; offset < 9; offset++) {
    const day = addDays(today, offset);
    const wd = weekdayIndex(day);
    for (const rule of recurringRules) {
      if (rule.wd !== wd) continue;
      const targetName = normalizeName(rule.cu);
      const alreadyExists = existingReal.some(
        (o) =>
          o.day === day.key &&
          normalizeName(o.cu) === targetName &&
          Math.abs((o.st ?? 0) - rule.st) <= 45,
      );
      if (alreadyExists) continue;

      const recKey = `rec|${targetName.replace(/\s/g, "_")}|${day.key}|${rule.st}`;
      O[recKey] = {
        k: recKey,
        id: "",
        day: day.key,
        st: rule.st,
        en: rule.en ?? null,
        cu: rule.cu,
        ad: rule.ad,
        sv: rule.sv,
        rec: 1,
        src: "recurring",
        pr: rule.pr ? [rule.pr] : [],
      };
    }
  }

  // Project next single cycle for active recurring clients (`Weekly`, `Biweekly`, `Every 3/4 Weeks`)
  // and materialize explicitly postponed future appointments (`post` -> `next`).
  const allRealForProj = Object.values(O).filter(
    (o) => !o.src || o.src === "email",
  );
  const postMessages = messages.filter((m) => m.k === "post" && m.cu && m.next);
  const todayDn = dayNumber(today.key);
  const todayUtcMs = dayToUtcMs(today.key);

  for (let offset = 0; offset < 9; offset++) {
    const dayObj = addDays(today, offset);
    const dayKey = dayObj.key;
    const targetUtcMs = dayToUtcMs(dayKey);

    for (const b of allRealForProj) {
      if (b.gone) continue;
      const interval = fqToIntervalDays(b.fq);
      if (!interval) continue;

      const bUtcMs = dayToUtcMs(b.day);
      const diffDays = Math.round((targetUtcMs - bUtcMs) / 86_400_000);
      if (diffDays !== interval) continue;

      if (Object.values(O).some((x) => x.day === dayKey && samePersonOrLoc(x, b))) {
        continue;
      }

      const wd = weekdayIndex(parseDayKey(b.day));
      const hasNewerSameWeekday = allRealForProj.some((x) => {
        if (!samePersonOrLoc(x, b)) return false;
        const xUtcMs = dayToUtcMs(x.day);
        return (
          xUtcMs > bUtcMs &&
          xUtcMs <= targetUtcMs &&
          weekdayIndex(parseDayKey(x.day)) === wd
        );
      });
      if (hasNewerSameWeekday) continue;

      const postBlocked = postMessages.some(
        (m) =>
          normalizeName(m.cu) === normalizeName(b.cu) &&
          m.t >= (b.cf || 0) &&
          dayToUtcMs(etParts(m.t).key) <= targetUtcMs &&
          dayToUtcMs(m.next!) > targetUtcMs &&
          weekdayIndex(parseDayKey(m.next!)) === wd,
      );
      if (postBlocked) continue;

      const cuSlug = normalizeName(b.cu).replace(/\s/g, "_") || "cliente";
      const projKey = `proj|${cuSlug}|${dayKey}|${b.st ?? "tbd"}`;
      O[projKey] = {
        k: projKey,
        id: "",
        day: dayKey,
        st: b.st,
        en: b.en,
        cu: b.cu,
        ph: b.ph,
        ad: b.ad,
        sv: b.sv,
        fq: b.fq,
        pr: b.pr ? [...b.pr] : [],
        to: b.to,
        pm: b.pm,
        rec: offset >= 1 ? 1 : undefined,
        src: "projected",
      };
    }
  }

  for (const m of postMessages) {
    const nextDay = m.next!;
    const nextDn = dayNumber(nextDay);
    if (nextDn < todayDn || nextDn > dayNumber(addDays(today, 14).key)) continue;

    const cuNorm = normalizeName(m.cu);
    if (!cuNorm) continue;
    const nextWd = weekdayIndex(parseDayKey(nextDay));
    const nextUtcMs = dayToUtcMs(nextDay);
    if (nextUtcMs < todayUtcMs) continue;

    if (
      Object.values(O).some(
        (x) => x.day === nextDay && normalizeName(x.cu) === cuNorm,
      )
    ) {
      continue;
    }

    const superseded = postMessages.some(
      (l) =>
        l.t > m.t &&
        normalizeName(l.cu) === cuNorm &&
        l.next &&
        weekdayIndex(parseDayKey(l.next)) === nextWd,
    );
    if (superseded) continue;

    const priorForCustomer = allRealForProj
      .filter(
        (x) =>
          normalizeName(x.cu) === cuNorm && dayToUtcMs(x.day) <= nextUtcMs,
      )
      .sort((a, b) => dayToUtcMs(b.day) - dayToUtcMs(a.day));
    const sample =
      priorForCustomer.find(
        (x) => weekdayIndex(parseDayKey(x.day)) === nextWd,
      ) || priorForCustomer[0];

    const postKey = `post|${cuNorm.replace(/\s/g, "_")}|${nextDay}`;
    O[postKey] = {
      k: postKey,
      id: "",
      day: nextDay,
      st: sample?.st ?? null,
      en: sample?.en ?? null,
      cu: sample?.cu || m.cu!,
      ph: sample?.ph,
      ad: sample?.ad,
      sv: sample?.sv,
      fq: sample?.fq,
      pr: sample?.pr ? [...sample.pr] : [],
      to: sample?.to,
      pm: sample?.pm,
      rec: nextDn > todayDn ? 1 : undefined,
      src: "post",
    };
  }

  return { O, EV, AL, LD };
}

export function computeCleaningStatus(
  booking: Pick<ScheduledBooking, "id" | "day" | "st">,
  events: StatusEvent[],
  todayParts: ETDateParts,
  nowMs: number = Date.now(),
): ComputedStatus {
  const relevant = events.filter((e) => e.b === booking.id && e.day === booking.day);
  const providersMap: Record<string, ProviderProgress> = {};
  let noOtw = 0;
  let noIn = 0;

  for (const ev of relevant) {
    if (ev.k === "noOtw") {
      noOtw = ev.t;
      continue;
    }
    if (ev.k === "noIn") {
      noIn = ev.t;
      continue;
    }
    const name = ev.w || "?";
    const entry = providersMap[name] || (providersMap[name] = { w: name });
    if (ev.k === "otw" && !entry.otw) entry.otw = ev.t;
    if (ev.k === "in" && !entry.in) entry.in = ev.t;
    if (ev.k === "out") entry.out = ev.t;
  }

  const ps = Object.values(providersMap);
  const ins = ps.filter((p) => p.in != null);
  const isToday = booking.day === todayParts.key;
  const isPast = dayNumber(booking.day) < dayNumber(todayParts.key);

  let st: CleaningStatus = "sched";
  if (ins.length > 0 && ins.every((p) => p.out != null && p.out >= (p.in ?? 0))) {
    st = "done";
  } else if (ins.length > 0) {
    st = "clean";
  } else if (ps.some((p) => p.otw != null)) {
    st = "otw";
  } else if (isToday && booking.st != null && todayParts.min >= booking.st + 10) {
    st = "late";
  } else if (
    isToday &&
    (noOtw > 0 || (booking.st != null && todayParts.min >= booking.st - 20))
  ) {
    st = "warn";
  } else if (isPast) {
    st = "nodata";
  }

  const firstIn = ins.length > 0 ? Math.min(...ins.map((p) => p.in as number)) : null;
  const lastOut =
    st === "done" ? Math.max(...ins.map((p) => p.out as number)) : null;

  return {
    st,
    ps,
    noOtw,
    noIn,
    late: firstIn && booking.st != null ? etParts(firstIn).min - booking.st : null,
    work: firstIn ? ((lastOut || nowMs) - firstIn) / 60_000 : null,
  };
}

export function isUnconfirmedGhost(
  booking: Pick<ScheduledBooking, "day" | "st" | "cf" | "rec">,
  nowMs: number = Date.now(),
): boolean {
  if (booking.rec === 1) return false;
  const startEpoch = epochET(booking.day, booking.st);
  return nowMs > startEpoch - 22.5 * 3_600_000 && !((booking.cf || 0) >= startEpoch - 26 * 3_600_000);
}

export function isBookingVisible(
  booking: ScheduledBooking,
  hiddenBookings: Record<string, 1 | -1>,
  nowMs: number = Date.now(),
): boolean {
  const override = hiddenBookings[booking.k];
  if (override === -1) return true;
  if (override === 1) return false;
  return !booking.gone && !isUnconfirmedGhost(booking, nowMs);
}

export function getGoneReason(
  booking: ScheduledBooking,
  hiddenBookings: Record<string, 1 | -1>,
): string {
  if (hiddenBookings[booking.k] === 1) return "Tirada da agenda manualmente";
  if (booking.gone) return booking.why || "";
  return "Sem lembrete do Booking Koala na véspera (provavelmente apagada)";
}

export function matchPayment(
  booking: Pick<ScheduledBooking, "k" | "day" | "cu">,
  alerts: AlertItem[],
  paidManual: Record<string, ManualPaymentEntry>,
): PaymentMatchResult | null {
  const man = paidManual[booking.k];
  if (man && man.a) {
    return {
      ok: 1,
      p: [{ amt: `$${man.a}`, d: man.v, cu: booking.cu, t: man.t || 0, man: 1 }],
    };
  }

  const dayObj = parseDayKey(booking.day);
  const windowStart = dayNumber(addDays(dayObj, -2).key);
  const windowEnd = dayNumber(addDays(dayObj, 4).key);
  const targetName = normalizeName(booking.cu);
  const targetLast = targetName.split(" ").pop() || "";

  const candidates = alerts.filter((a) => {
    if (a.k !== "rcv") return false;
    const dn = dayNumber(etParts(a.t).key);
    return dn >= windowStart && dn <= windowEnd;
  });

  const exact = candidates.filter((p) => {
    const pn = normalizeName(p.cu);
    if (pn === targetName) return true;
    const pCompact = pn.replace(/\s/g, "");
    const tCompact = targetName.replace(/\s/g, "");
    return (
      pCompact.length >= 6 &&
      tCompact.length >= 6 &&
      (pCompact.includes(tCompact.slice(0, 8)) || tCompact.includes(pCompact.slice(0, 8)))
    );
  });
  if (exact.length > 0) {
    return { ok: 1, p: exact.map((e) => ({ amt: e.amt, d: e.d, cu: e.cu, t: e.t })) };
  }

  const surnameMatch = candidates.filter(
    (p) => targetLast.length >= 4 && normalizeName(p.cu).split(" ").pop() === targetLast,
  );
  if (surnameMatch.length > 0) {
    return {
      ok: 0,
      p: surnameMatch.map((e) => ({ amt: e.amt, d: e.d, cu: e.cu, t: e.t })),
    };
  }

  return null;
}

export function computeDailyPaymentTotals(
  alerts: AlertItem[],
  paidManual: Record<string, ManualPaymentEntry>,
  todayKey: string,
): { total: number; square: number; venmo: number; zelle: number; count: number } {
  const autoToday = alerts.filter(
    (a) => a.k === "rcv" && etParts(a.t).key === todayKey,
  );
  const manualToday = Object.values(paidManual).filter(
    (m) => m.t && etParts(m.t).key === todayKey,
  );

  const sumAuto = (src?: string) =>
    autoToday
      .filter((a) => !src || a.d === src)
      .reduce((acc, a) => acc + (parseFloat(a.amt.replace(/[$,]/g, "")) || 0), 0);

  const sumManual = (method?: string) =>
    manualToday
      .filter((m) => !method || m.v === method)
      .reduce((acc, m) => acc + (Number(m.a) || 0), 0);

  return {
    total: sumAuto() + sumManual(),
    square: sumAuto("Square") + sumManual("Square"),
    venmo: sumAuto("Venmo") + sumManual("Venmo"),
    zelle: sumAuto("Zelle") + sumManual("Zelle"),
    count: autoToday.length + manualToday.length,
  };
}
