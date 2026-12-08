import { describe, expect, it } from "vitest";
import { relativeWhen } from "../time";

describe("relativeWhen", () => {
  const nowMs = new Date("2026-12-07T16:00:00Z").getTime();

  it("labels today, yesterday and older timestamps in Atlanta time", () => {
    expect(relativeWhen(nowMs, nowMs)).toBe("hoje 11:00am");
    expect(relativeWhen(nowMs - 86_400_000, nowMs)).toBe("ontem 11:00am");
    expect(relativeWhen(nowMs - 3 * 86_400_000, nowMs)).toBe("04/12 11:00am");
  });

  it("returns a dash instead of throwing for missing or invalid timestamps", () => {
    expect(relativeWhen(0, nowMs)).toBe("–");
    expect(relativeWhen(Number.NaN, nowMs)).toBe("–");
    expect(relativeWhen(Number.POSITIVE_INFINITY, nowMs)).toBe("–");
  });
});
