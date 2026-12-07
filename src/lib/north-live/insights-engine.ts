import {
  computeCleaningStatus,
  isBookingVisible,
  matchPayment,
  normalizeName,
} from "./schedule-engine";
import { dayNumber, etParts, parseDayKey } from "./time";
import type {
  AlertItem,
  ManualPaymentEntry,
  ScheduledBooking,
  StatusEvent,
} from "./types";

export function parseUsdAmount(raw: string | null | undefined): number {
  const m = /[\d,]+(?:\.\d{1,2})?/.exec(String(raw || ""));
  if (!m) return 0;
  return parseFloat(m[0].replace(/,/g, "")) || 0;
}

export interface MoneyOnTableItem {
  booking: ScheduledBooking;
  expectedAmount: number;
  reason: "unpaid_done" | "card_declined" | "unassigned" | "cash_pending";
  reasonLabel: string;
}

export interface MoneyOnTableSummary {
  totalAtRisk: number;
  unpaidAmount: number;
  declinedAmount: number;
  unassignedAmount: number;
  items: MoneyOnTableItem[];
}

/** Identifies completed/past unpaid bookings, declined cards, and unassigned future jobs carrying revenue risk. */
export function computeMoneyOnTable(
  bookingsByKey: Record<string, ScheduledBooking>,
  alerts: AlertItem[],
  paidManual: Record<string, ManualPaymentEntry>,
  hiddenBookings: Record<string, 1 | -1>,
  nowMs: number = Date.now(),
): MoneyOnTableSummary {
  const today = etParts(nowMs);
  const todayDn = dayNumber(today.key);
  const minDn = todayDn - 7;
  const maxDn = todayDn + 7;

  const recentDeclinedBids = new Set(
    alerts
      .filter((a) => a.k === "decl" && nowMs - a.t <= 7 * 86_400_000 && a.b)
      .map((a) => a.b),
  );
  const recentMoneyBids = new Set(
    alerts
      .filter((a) => a.k === "money" && nowMs - a.t <= 7 * 86_400_000 && a.b)
      .map((a) => a.b),
  );

  const items: MoneyOnTableItem[] = [];
  let unpaidAmount = 0;
  let declinedAmount = 0;
  let unassignedAmount = 0;

  for (const b of Object.values(bookingsByKey)) {
    if (!isBookingVisible(b, hiddenBookings, nowMs)) continue;
    const dn = dayNumber(b.day);
    if (dn < minDn || dn > maxDn) continue;

    const amount = parseUsdAmount(b.to);
    const pay = matchPayment(b, alerts, paidManual);
    const isPaid = Boolean(pay?.ok);

    if (b.id && recentDeclinedBids.has(b.id) && !isPaid) {
      declinedAmount += amount;
      items.push({
        booking: b,
        expectedAmount: amount,
        reason: "card_declined",
        reasonLabel: "Cartão recusado",
      });
      continue;
    }

    if ((b.unas || (b.pr?.length ?? 0) === 0) && dn >= todayDn) {
      if (!b.src || b.src === "email" || b.src === "projected" || b.src === "post") {
        unassignedAmount += amount;
        items.push({
          booking: b,
          expectedAmount: amount,
          reason: "unassigned",
          reasonLabel: "Sem cleaner atribuída",
        });
        continue;
      }
    }

    if (isPaid) continue;

    const endEstimateMin = b.en ?? (b.st != null ? b.st + 120 : 18 * 60);
    const hasOccurred = dn < todayDn || (dn === todayDn && today.min >= endEstimateMin);
    if (!hasOccurred && !(b.id && recentMoneyBids.has(b.id))) continue;

    if (amount > 0) {
      unpaidAmount += amount;
      items.push({
        booking: b,
        expectedAmount: amount,
        reason:
          b.id && recentMoneyBids.has(b.id) ? "cash_pending" : "unpaid_done",
        reasonLabel:
          b.id && recentMoneyBids.has(b.id)
            ? "Dinheiro a cobrar"
            : dn < todayDn
              ? "Limpeza anterior sem pagamento"
              : "Concluída hoje sem pagamento",
      });
    }
  }

  items.sort((a, b) => {
    const prio = { card_declined: 0, cash_pending: 1, unpaid_done: 2, unassigned: 3 };
    return (
      prio[a.reason] - prio[b.reason] ||
      dayNumber(b.booking.day) - dayNumber(a.booking.day) ||
      b.expectedAmount - a.expectedAmount
    );
  });

  return {
    totalAtRisk: unpaidAmount + declinedAmount + unassignedAmount,
    unpaidAmount,
    declinedAmount,
    unassignedAmount,
    items,
  };
}

export interface CleanerPayrollRow {
  cleaner: string;
  teamLabel: string;
  totalJobs: number;
  doneJobs: number;
  scheduledJobs: number;
  workedMinutes: number;
  grossRevenue: number;
  payoutAmount: number;
  noOtwCount: number;
  lateCount: number;
  avgRating: number | null;
  ratingCount: number;
}

/** Aggregates jobs, clock-in/out duration, gross revenue, and estimated payout per cleaner. */
export function computeCleanerPayroll(
  bookingsByKey: Record<string, ScheduledBooking>,
  events: StatusEvent[],
  alerts: AlertItem[],
  teams: Record<string, string>,
  hiddenBookings: Record<string, 1 | -1>,
  dayKeys: string[],
  commissionPct: number,
  nowMs: number = Date.now(),
): {
  rows: CleanerPayrollRow[];
  totalGross: number;
  totalPayout: number;
  totalJobs: number;
} {
  const daySet = new Set(dayKeys);
  const today = etParts(nowMs);
  const ratio = Math.max(0, Math.min(100, commissionPct)) / 100;

  type Acc = Omit<CleanerPayrollRow, "avgRating" | "payoutAmount"> & {
    ratingSum: number;
  };
  const map = new Map<string, Acc>();

  const ensure = (name: string): Acc => {
    const key = normalizeName(name) || "sem_cleaner";
    let acc = map.get(key);
    if (!acc) {
      acc = {
        cleaner: name || "Sem cleaner",
        teamLabel: teams[name] || name || "Sem equipe",
        totalJobs: 0,
        doneJobs: 0,
        scheduledJobs: 0,
        workedMinutes: 0,
        grossRevenue: 0,
        noOtwCount: 0,
        lateCount: 0,
        ratingCount: 0,
        ratingSum: 0,
      };
      map.set(key, acc);
    }
    return acc;
  };

  let totalGross = 0;
  let totalJobs = 0;

  for (const b of Object.values(bookingsByKey)) {
    if (!daySet.has(b.day) || !isBookingVisible(b, hiddenBookings, nowMs)) continue;
    const status = computeCleaningStatus(b, events, today, nowMs);
    const amount = parseUsdAmount(b.to);
    totalGross += amount;
    totalJobs++;

    const cleaners =
      status.ps.length > 0
        ? status.ps.map((p) => p.w)
        : b.pr && b.pr.length > 0
          ? b.pr
          : ["Sem cleaner"];
    const shareAmount = amount / cleaners.length;
    const perCleanerWork =
      status.work != null && status.work > 0 ? Math.round(status.work) : 0;

    for (const cleaner of cleaners) {
      const acc = ensure(cleaner);
      acc.totalJobs++;
      if (status.st === "done") acc.doneJobs++;
      else acc.scheduledJobs++;
      acc.grossRevenue += shareAmount;
      const pStats = status.ps.find(
        (p) => normalizeName(p.w) === normalizeName(cleaner),
      );
      if (pStats?.in != null && pStats?.out != null && pStats.out > pStats.in) {
        acc.workedMinutes += Math.round((pStats.out - pStats.in) / 60_000);
      } else if (cleaners.length === 1 && perCleanerWork > 0) {
        acc.workedMinutes += perCleanerWork;
      }
      if (status.noOtw > 0) acc.noOtwCount++;
      if (status.late != null && status.late > 10) acc.lateCount++;
    }
  }

  for (const a of alerts) {
    if ((a.k === "rev" || a.k === "low") && a.rt != null && a.w) {
      for (const part of a.w.split(/\s*,\s*/).filter(Boolean)) {
        const key = normalizeName(part);
        const acc = map.get(key);
        if (acc) {
          acc.ratingSum += a.rt;
          acc.ratingCount++;
        }
      }
    }
  }

  const rows: CleanerPayrollRow[] = [...map.values()]
    .map((acc) => ({
      cleaner: acc.cleaner,
      teamLabel: acc.teamLabel,
      totalJobs: acc.totalJobs,
      doneJobs: acc.doneJobs,
      scheduledJobs: acc.scheduledJobs,
      workedMinutes: acc.workedMinutes,
      grossRevenue: acc.grossRevenue,
      payoutAmount: acc.grossRevenue * ratio,
      noOtwCount: acc.noOtwCount,
      lateCount: acc.lateCount,
      ratingCount: acc.ratingCount,
      avgRating: acc.ratingCount > 0 ? acc.ratingSum / acc.ratingCount : null,
    }))
    .sort((a, b) => b.grossRevenue - a.grossRevenue || b.totalJobs - a.totalJobs);

  return {
    rows,
    totalGross,
    totalPayout: totalGross * ratio,
    totalJobs,
  };
}

export interface CleanerSatisfactionScore {
  cleaner: string;
  teamLabel: string;
  score: number; // 0..100 composite quality score
  avgRating: number | null;
  ratingCount: number;
  lowRatingCount: number;
  otwCount: number;
  noOtwCount: number;
  otwRate: number | null;
  onTimeCount: number;
  lateCount: number;
  completedCount: number;
}

/** Computes multi-metric cleaner ranking from reviews, On-the-Way events, and punctuality. */
export function computeSatisfactionRanking(
  events: StatusEvent[],
  alerts: AlertItem[],
  bookingsByKey: Record<string, ScheduledBooking>,
  teams: Record<string, string>,
  nowMs: number = Date.now(),
): CleanerSatisfactionScore[] {
  const cutoff = nowMs - 35 * 86_400_000;
  const bookingByIdAndDay = new Map<string, ScheduledBooking>();
  for (const b of Object.values(bookingsByKey)) {
    if (b.id) bookingByIdAndDay.set(`${b.id}|${b.day}`, b);
  }

  type Acc = {
    cleaner: string;
    teamLabel: string;
    ratingSum: number;
    ratingCount: number;
    lowRatingCount: number;
    otwCount: number;
    noOtwCount: number;
    onTimeCount: number;
    lateCount: number;
    completedCount: number;
  };
  const map = new Map<string, Acc>();
  const ensure = (name: string): Acc => {
    const clean = name.trim() || "Sem nome";
    const key = normalizeName(clean) || clean;
    let cur = map.get(key);
    if (!cur) {
      cur = {
        cleaner: clean,
        teamLabel: teams[clean] || clean,
        ratingSum: 0,
        ratingCount: 0,
        lowRatingCount: 0,
        otwCount: 0,
        noOtwCount: 0,
        onTimeCount: 0,
        lateCount: 0,
        completedCount: 0,
      };
      map.set(key, cur);
    }
    return cur;
  };

  for (const ev of events) {
    if (ev.t < cutoff) continue;
    const b = bookingByIdAndDay.get(`${ev.b}|${ev.day}`);
    if (ev.w) {
      const acc = ensure(ev.w);
      if (ev.k === "otw") acc.otwCount++;
      if (ev.k === "out") acc.completedCount++;
      if (ev.k === "in" && b && b.st != null) {
        const diff = etParts(ev.t).min - b.st;
        if (diff <= 10) acc.onTimeCount++;
        else acc.lateCount++;
      }
    } else if (ev.k === "noOtw" && b?.pr?.length) {
      for (const p of b.pr) ensure(p).noOtwCount++;
    }
  }

  for (const a of alerts) {
    if (a.t < cutoff) continue;
    if ((a.k === "rev" || a.k === "low") && a.w && !/google/i.test(a.w)) {
      for (const part of a.w.split(/\s*,\s*/).filter(Boolean)) {
        const acc = ensure(part);
        if (a.rt != null) {
          acc.ratingSum += a.rt;
          acc.ratingCount++;
        }
        if (a.k === "low" || (a.rt != null && a.rt < 4)) {
          acc.lowRatingCount++;
        }
      }
    }
  }

  return [...map.values()]
    .filter(
      (a) =>
        a.cleaner !== "Sem nome" &&
        a.otwCount + a.noOtwCount + a.completedCount + a.ratingCount > 0,
    )
    .map((a) => {
      const avgRating = a.ratingCount > 0 ? a.ratingSum / a.ratingCount : null;
      const totalOtwSignals = a.otwCount + a.noOtwCount;
      const otwRate =
        totalOtwSignals > 0
          ? Math.round((a.otwCount / totalOtwSignals) * 100)
          : null;
      const totalPunct = a.onTimeCount + a.lateCount;
      const punctRate = totalPunct > 0 ? a.onTimeCount / totalPunct : 1;
      const ratingFactor = avgRating != null ? avgRating / 5 : 0.9;
      const otwFactor = otwRate != null ? otwRate / 100 : 0.85;
      const score = Math.round(
        (ratingFactor * 45 + otwFactor * 35 + punctRate * 20) -
          a.lowRatingCount * 10,
      );

      return {
        cleaner: a.cleaner,
        teamLabel: a.teamLabel,
        score: Math.max(0, Math.min(100, score)),
        avgRating,
        ratingCount: a.ratingCount,
        lowRatingCount: a.lowRatingCount,
        otwCount: a.otwCount,
        noOtwCount: a.noOtwCount,
        otwRate,
        onTimeCount: a.onTimeCount,
        lateCount: a.lateCount,
        completedCount: a.completedCount,
      };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.completedCount - a.completedCount ||
        (b.avgRating ?? 0) - (a.avgRating ?? 0),
    );
}

/** Returns Monday..Sunday (7 day keys) containing `referenceDayKey`. */
export function getWeekDayKeys(referenceDayKey: string): string[] {
  const p = parseDayKey(referenceDayKey);
  const utc = new Date(Date.UTC(p.y, p.m - 1, p.d));
  const wd = utc.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = wd === 0 ? -6 : 1 - wd;
  const monday = new Date(Date.UTC(p.y, p.m - 1, p.d + offsetToMonday));
  const keys: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday.getTime() + i * 86_400_000);
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const yyyy = d.getUTCFullYear();
    keys.push(`${mm}/${dd}/${yyyy}`);
  }
  return keys;
}
