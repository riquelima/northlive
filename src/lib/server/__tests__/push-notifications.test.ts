import { describe, expect, it } from "vitest";
import type { ParsedMessage } from "@/lib/north-live/types";
import { buildPushPayloadsForNewMessages } from "@/lib/server/push";

describe("buildPushPayloadsForNewMessages", () => {
  const nowMs = new Date("2026-12-07T16:00:00Z").getTime();

  it("emits a single summary notification on initial backfill of historical emails", () => {
    const oldMessages: ParsedMessage[] = [
      {
        id: "old-1",
        t: nowMs - 8 * 3_600_000,
        k: "canc",
        s: "Cancelled booking",
        cu: "Sarah Miller",
        bid: "9012",
      },
      {
        id: "old-2",
        t: nowMs - 24 * 3_600_000,
        k: "rcv",
        s: "Square payment",
        cu: "John Doe",
        amt: "$185.00",
      },
    ];

    const payloads = buildPushPayloadsForNewMessages(oldMessages, false, nowMs);
    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({
      title: "✅ North Live pronto",
      url: "/?tab=agenda",
      tag: "north-live-seed",
    });
  });

  it("emits targeted payloads for status updates, alerts, payments, and reviews", () => {
    const incremental: ParsedMessage[] = [
      {
        id: "m-rem",
        t: nowMs - 5_000,
        k: "rem",
        s: "Reminder",
      },
      {
        id: "m-canc",
        t: nowMs - 10_000,
        k: "canc",
        s: "Booking cancelled by client",
        cu: "Ana Costa",
        bid: "4421",
      },
      {
        id: "m-otw",
        t: nowMs - 20_000,
        k: "otw",
        s: "On the way",
        who: "Maria",
        cu: "Carla Dias",
        bid: "4422",
      },
      {
        id: "m-in",
        t: nowMs - 30_000,
        k: "in",
        s: "Clock in",
        who: "Paula",
        cu: "Mark Reed",
        bid: "4423",
      },
      {
        id: "m-out",
        t: nowMs - 40_000,
        k: "out",
        s: "Clock out",
        who: "Sofia",
        cu: "Lisa King",
        bid: "4424",
      },
      {
        id: "m-rcv",
        t: nowMs - 50_000,
        k: "rcv",
        s: "You received $220.00 via Venmo",
        cu: "Venmo Payment",
        amt: "$220.00",
      },
      {
        id: "m-rev",
        t: nowMs - 60_000,
        k: "rev",
        s: "New 5 star rating",
        cu: "Emily Ross",
        d: "Spotless home!",
      },
    ];

    const payloads = buildPushPayloadsForNewMessages(incremental, true, nowMs);

    expect(payloads).toHaveLength(6);

    const canc = payloads.find((p) => p.tag === "nl-alert-m-canc");
    expect(canc).toBeDefined();
    expect(canc?.title).toBe("❌ Reserva cancelada · Ana Costa");
    expect(canc?.url).toBe("/?tab=alertas");

    const otw = payloads.find((p) => p.tag === "nl-status-m-otw");
    expect(otw).toBeDefined();
    expect(otw?.title).toBe("🚗 Maria está a caminho");
    expect(otw?.url).toBe("/?tab=agenda");

    const clockIn = payloads.find((p) => p.tag === "nl-status-m-in");
    expect(clockIn?.title).toBe("🏠 Paula chegou");
    expect(clockIn?.url).toBe("/?tab=agenda");

    const clockOut = payloads.find((p) => p.tag === "nl-status-m-out");
    expect(clockOut?.title).toBe("✅ Sofia finalizou");
    expect(clockOut?.url).toBe("/?tab=agenda");

    const rcv = payloads.find((p) => p.tag === "nl-alert-m-rcv");
    expect(rcv).toBeDefined();
    expect(rcv?.title).toBe("✅ Pagamento recebido");
    expect(rcv?.body).toContain("$220.00");
    expect(rcv?.url).toBe("/?tab=pag");

    const rev = payloads.find((p) => p.tag === "nl-alert-m-rev");
    expect(rev).toBeDefined();
    expect(rev?.title).toBe("⭐ Avaliação · Emily Ross");
    expect(rev?.body).toContain("Spotless home!");
    expect(rev?.url).toBe("/?tab=rev");
  });
});
