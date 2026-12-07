import { describe, expect, it } from "vitest";
import {
  DEFAULT_RECURRING_RULES,
  buildSchedule,
  computeCleaningStatus,
  computeDailyPaymentTotals,
  isBookingVisible,
  matchPayment,
} from "../schedule-engine";
import { epochET, etParts } from "../time";
import type { ParsedMessage } from "../types";

describe("schedule-engine", () => {
  it("separates recurring appointments with same bookingId by date and moves rescheduled dates", () => {
    const dec07Noon = Date.UTC(2026, 11, 7, 17, 0); // 12:00 PM EST
    const messages: ParsedMessage[] = [
      {
        id: "m1",
        t: Date.UTC(2026, 11, 6, 14, 0),
        k: "newb",
        s: "New booking",
        bid: "1534",
        bk: {
          id: "1534",
          cu: "Tyler Darnell",
          ph: "404-111-2222",
          day: "12/07/2026",
          st: 540,
          en: 660,
          ad: "100 Main St",
          sv: "Standard",
          fq: "Weekly",
          pr: ["Maria"],
          to: "$180.00",
          pm: "Zelle",
        },
      },
      {
        id: "m2",
        t: Date.UTC(2026, 11, 6, 16, 0),
        k: "mod",
        s: "Modified",
        bid: "1534",
        prev: "12/07/2026",
        pst: 540,
        bk: {
          id: "1534",
          cu: "Tyler Darnell",
          ph: "404-111-2222",
          day: "12/08/2026",
          st: 600,
          en: null,
          ad: "100 Main St",
          sv: "",
          fq: "",
          pr: ["Carla"],
          to: "",
          pm: "",
        },
      },
    ];

    const state = buildSchedule(messages, [], dec07Noon);
    const oldItem = state.O["1534|12/07/2026"];
    const newItem = state.O["1534|12/08/2026"];

    expect(oldItem?.gone).toBe("moved");
    expect(oldItem?.why).toContain("Reagendada para 08/12");
    expect(newItem?.gone).toBeUndefined();
    expect(newItem?.pr).toEqual(["Carla"]);
    expect(newItem?.ph).toBe("404-111-2222");
  });

  it("hides unconfirmed bookings without an eve reminder and restores when manually unhidden", () => {
    // Appointment at 12/07/2026 9:00 AM EST
    const apptEpoch = epochET("12/07/2026", 540);
    // Old booking confirmation from 5 days earlier (before 26h eve window)
    const oldBookingConfirm = apptEpoch - 5 * 86400_000;
    const nowEpoch = apptEpoch - 60_000; // 8:59 AM on 12/07

    const messages: ParsedMessage[] = [
      {
        id: "m_old",
        t: oldBookingConfirm,
        k: "newb",
        s: "New booking",
        bid: "3767",
        bk: {
          id: "3767",
          cu: "Jonathan Perry",
          ph: "",
          day: "12/07/2026",
          st: 540,
          en: null,
          ad: "22 Pine St",
          sv: "Standard",
          fq: "Weekly",
          pr: ["Ana"],
          to: "$200.00",
          pm: "Zelle",
        },
      },
    ];

    const state = buildSchedule(messages, [], nowEpoch);
    const item = state.O["3767|12/07/2026"];

    expect(isBookingVisible(item, {}, nowEpoch)).toBe(false);
    expect(isBookingVisible(item, { [item.k]: -1 }, nowEpoch)).toBe(true);
  });

  it("generates Naturalbody SPA recurring slots and removes placeholder once real reminder arrives", () => {
    // Mon 12/07/2026 10:00 AM EST
    const nowMs = epochET("12/07/2026", 600);
    const reminders: ParsedMessage[] = [
      {
        id: "m_spa_9pm",
        t: nowMs - 14 * 3600_000,
        k: "rem",
        s: "coming up soon",
        bid: "9901",
        bk: {
          id: "9901",
          cu: "Naturalbody SPA",
          ph: "404-999-0000",
          day: "12/07/2026",
          st: 21 * 60, // 9:00 PM
          en: 22 * 60,
          ad: "Spa Suite 1",
          sv: "Commercial",
          fq: "Weekly",
          pr: ["Team A"],
          to: "$150.00",
          pm: "Invoice",
        },
      },
    ];

    const state = buildSchedule(reminders, DEFAULT_RECURRING_RULES, nowMs);
    const monBookings = Object.values(state.O).filter((o) => o.day === "12/07/2026");

    // 9:00 PM should be ONLY the real booking (#9901), not duplicated with rec placeholder
    const ninePm = monBookings.filter((o) => o.st === 21 * 60);
    expect(ninePm).toHaveLength(1);
    expect(ninePm[0].id).toBe("9901");
    expect(ninePm[0].rec).toBeUndefined();

    // 10:00 PM should still appear as fixed recurring placeholder
    const tenPm = monBookings.filter((o) => o.st === 22 * 60);
    expect(tenPm).toHaveLength(1);
    expect(tenPm[0].rec).toBe(1);
  });

  it("matches exact Square, surname-only Venmo ('confira'), and manual Zelle totals", () => {
    const nowMs = epochET("12/07/2026", 15 * 60);
    const messages: ParsedMessage[] = [
      {
        id: "p1",
        t: epochET("12/07/2026", 12 * 60),
        k: "rcv",
        s: "$271.40 payment received from Ryan Green",
        cu: "Ryan Green",
        amt: "$271.40",
        d: "Square",
      },
      {
        id: "p2",
        t: epochET("12/07/2026", 13 * 60),
        k: "rcv",
        s: "matt stanford paid you $250.00",
        cu: "matt stanford",
        amt: "$250.00",
        d: "Venmo",
      },
    ];

    const state = buildSchedule(messages, [], nowMs);
    const ryanMatch = matchPayment(
      { k: "100|12/07/2026", day: "12/07/2026", cu: "Ryan Green" },
      state.AL,
      {},
    );
    expect(ryanMatch?.ok).toBe(1);
    expect(ryanMatch?.p[0].amt).toBe("$271.40");

    const hangMatch = matchPayment(
      { k: "101|12/07/2026", day: "12/07/2026", cu: "Hang Stanford" },
      state.AL,
      {},
    );
    expect(hangMatch?.ok).toBe(0);
    expect(hangMatch?.p[0].cu).toBe("matt stanford");

    const totals = computeDailyPaymentTotals(
      state.AL,
      { "102|12/07/2026": { a: "180.00", v: "Zelle", t: epochET("12/07/2026", 14 * 60) } },
      "12/07/2026",
    );
    expect(totals.square).toBeCloseTo(271.4);
    expect(totals.venmo).toBeCloseTo(250);
    expect(totals.zelle).toBeCloseTo(180);
    expect(totals.total).toBeCloseTo(701.4);
  });

  it("computes cleaning statuses including late (+10m), cleaning duration, and done", () => {
    const startEpoch = epochET("12/07/2026", 540); // 9:00 AM
    const lateNowMs = epochET("12/07/2026", 555); // 9:15 AM
    const booking = { k: "50|12/07/2026", id: "50", day: "12/07/2026", st: 540, en: null, cu: "Client" };

    const lateStatus = computeCleaningStatus(booking, [], etParts(lateNowMs), lateNowMs);
    expect(lateStatus.st).toBe("late");

    const cleaningStatus = computeCleaningStatus(
      booking,
      [{ b: "50", day: "12/07/2026", k: "in", w: "Maria", t: startEpoch + 5 * 60_000 }],
      etParts(startEpoch + 65 * 60_000),
      startEpoch + 65 * 60_000,
    );
    expect(cleaningStatus.st).toBe("clean");
    expect(cleaningStatus.work).toBeCloseTo(60);

    const doneStatus = computeCleaningStatus(
      booking,
      [
        { b: "50", day: "12/07/2026", k: "in", w: "Maria", t: startEpoch },
        { b: "50", day: "12/07/2026", k: "out", w: "Maria", t: startEpoch + 90 * 60_000 },
      ],
      etParts(startEpoch + 100 * 60_000),
      startEpoch + 100 * 60_000,
    );
    expect(doneStatus.st).toBe("done");
    expect(doneStatus.work).toBeCloseTo(90);
  });
});
