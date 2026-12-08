import { describe, expect, it } from "vitest";
import {
  buildNotificationCopy,
  notificationCopyForAlert,
  notificationCopyForMessage,
  withAnnouncementIcon,
} from "@/lib/north-live/notification-copy";
import { ALERT_KIND_META } from "@/lib/north-live/schedule-engine";
import type { AlertItem, ParsedMessage } from "@/lib/north-live/types";

const nowMs = new Date("2026-12-07T16:00:00Z").getTime();

const base = {
  customer: "Alexandra Johnson",
  cleaner: "Jennifer Payne",
  day: "12/09/2026",
  time: 9 * 60,
  service: "Standard Cleaning",
};

describe("notification copy", () => {
  it("writes a scannable new booking notification", () => {
    const copy = buildNotificationCopy({ kind: "newb", ...base }, nowMs);
    expect(copy.title).toBe("✨ Nova reserva · Alexandra Johnson");
    expect(copy.body).toBe("qua 09/12, 9:00am · Standard Cleaning · com Jennifer Payne");
    expect(copy.tab).toBe("alertas");
  });

  it("asks for a professional on unassigned and removed-cleaner bookings", () => {
    expect(buildNotificationCopy({ kind: "unas", ...base }, nowMs).body).toBe(
      "qua 09/12, 9:00am · toque para atribuir",
    );
    expect(buildNotificationCopy({ kind: "movu", ...base }, nowMs).body).toBe(
      "qua 09/12, 9:00am · atribua outra profissional",
    );
  });

  it("shows the new and previous time for a rescheduled booking", () => {
    const copy = buildNotificationCopy(
      {
        kind: "mod",
        ...base,
        time: 10 * 60,
        prevDay: "12/08/2026",
        prevTime: 9 * 60,
      },
      nowMs,
    );
    expect(copy.title).toBe("🔄 Reserva alterada · Alexandra Johnson");
    expect(copy.body).toBe("Agora qua 09/12, 10:00am · antes ter 08/12, 9:00am");
  });

  it("states the new date for a postponed booking", () => {
    const copy = buildNotificationCopy(
      { kind: "post", ...base, nextDay: "12/12/2026" },
      nowMs,
    );
    expect(copy.title).toBe("⏭️ Cliente adiou · Alexandra Johnson");
    expect(copy.body).toBe("Nova data: sáb 12/12");
  });

  it("explains cancellation, cancellation requests, and time-change requests", () => {
    expect(buildNotificationCopy({ kind: "canc", ...base }, nowMs).body).toBe(
      "qua 09/12, 9:00am · horário liberado na agenda",
    );
    expect(buildNotificationCopy({ kind: "creq", ...base }, nowMs).body).toBe(
      "qua 09/12, 9:00am · confirme ou recuse no app",
    );
    expect(buildNotificationCopy({ kind: "sreq", ...base }, nowMs).body).toBe(
      "qua 09/12, 9:00am · combine o novo horário no app",
    );
  });

  it("puts the cleaner and the schedule time in missing-status alerts", () => {
    expect(buildNotificationCopy({ kind: "noOtw", ...base }, nowMs).body).toBe(
      "qua 09/12, 9:00am · Jennifer Payne ainda não marcou “a caminho”",
    );
    expect(buildNotificationCopy({ kind: "noIn", ...base }, nowMs).body).toBe(
      "qua 09/12, 9:00am · Jennifer Payne não fez check-in",
    );
    expect(buildNotificationCopy({ kind: "bdec", ...base }, nowMs).body).toBe(
      "qua 09/12, 9:00am · Jennifer Payne recusou",
    );
    expect(buildNotificationCopy({ kind: "acc", ...base }, nowMs).body).toBe(
      "qua 09/12, 9:00am · Jennifer Payne confirmou",
    );
    expect(buildNotificationCopy({ kind: "chk", ...base }, nowMs).body).toBe(
      "qua 09/12, 9:00am · limpeza finalizada",
    );
  });

  it("does not repeat labels the title already shows", () => {
    expect(buildNotificationCopy({ kind: "deact", ...base }, nowMs).body).toBe(
      "Cliente pediu para desativar a conta. Revise antes de excluir.",
    );
    expect(
      buildNotificationCopy(
        { kind: "sys", customer: "Micheline", detail: "Atualização do Booking Koala" },
        nowMs,
      ).body,
    ).toBe("Atualização recebida do Booking Koala.");
  });

  it("formats payment notifications with the amount first", () => {
    expect(
      buildNotificationCopy(
        {
          kind: "decl",
          customer: "Harper Wilkes-Sommers",
          amount: "$227.00",
          detail: "Pagamento recusado",
        },
        nowMs,
      ),
    ).toMatchObject({
      title: "💳 Cartão recusado · Harper Wilkes-Sommers",
      body: "$227.00 · atualize o cartão",
      tab: "pag",
    });

    expect(
      buildNotificationCopy(
        { kind: "rcv", customer: "Micheline St. Fleur", amount: "$249.75", detail: "Square" },
        nowMs,
      ).body,
    ).toBe("$249.75 · Square");

    expect(
      buildNotificationCopy(
        { kind: "dep", customer: "Square → banco", amount: "$253.00", detail: "Square" },
        nowMs,
      ),
    ).toMatchObject({
      title: "🏦 Depósito na conta",
      body: "$253.00 · via Square",
    });

    expect(
      buildNotificationCopy(
        { kind: "ref", customer: "Harper", amount: "$256.25", detail: "Reembolso emitido" },
        nowMs,
      ).body,
    ).toBe("$256.25");

    expect(
      buildNotificationCopy(
        { kind: "tip", customer: "Micheline", amount: "$240.00", cleaner: "Maria" },
        nowMs,
      ).body,
    ).toBe("$240.00 · para Maria");

    expect(
      buildNotificationCopy(
        { kind: "card", customer: "Micheline", detail: "Final do cartão 1234" },
        nowMs,
      ).body,
    ).toBe("Final do cartão 1234");
  });

  it("leads reviews with the rating and keeps the comment readable", () => {
    expect(
      buildNotificationCopy(
        {
          kind: "rev",
          customer: "Micheline St. Fleur",
          cleaner: "Jennifer Payne",
          rating: 5,
          detail: "Atendimento excelente!",
        },
        nowMs,
      ),
    ).toMatchObject({
      title: "⭐ Avaliação 5/5 · Micheline St. Fleur",
      body: "Atendimento excelente! · com Jennifer Payne",
      tab: "rev",
    });

    expect(
      buildNotificationCopy(
        {
          kind: "low",
          customer: "Alexandra Johnson",
          rating: 2,
          detail: "Cliente deixou uma nota baixa",
        },
        nowMs,
      ),
    ).toMatchObject({
      title: "⚠️ Nota baixa 2/5 · Alexandra Johnson",
      body: "Toque para ler a avaliação.",
    });
  });

  it("keeps an admin announcement title and message intact", () => {
    const copy = buildNotificationCopy(
      {
        kind: "notice",
        customer: "Reunião de equipe",
        detail: "Amanhã às 10h, no escritório.",
      },
      nowMs,
    );
    expect(copy.title).toBe("📣 Reunião de equipe");
    expect(copy.body).toBe("Amanhã às 10h, no escritório.");
  });

  it("writes cleaner status pings without needing a schedule", () => {
    expect(
      buildNotificationCopy(
        { kind: "otw", customer: "Carla Dias", cleaner: "Maria" },
        nowMs,
      ),
    ).toMatchObject({
      title: "🚗 Maria está a caminho",
      body: "Carla Dias",
      tab: "agenda",
    });
    expect(
      buildNotificationCopy({ kind: "in", customer: "Mark Reed", cleaner: "Paula" }, nowMs)
        .title,
    ).toBe("🏠 Paula chegou");
    expect(
      buildNotificationCopy({ kind: "out", customer: "Lisa King", cleaner: "Sofia" }, nowMs),
    ).toMatchObject({
      title: "✅ Sofia finalizou",
      body: "Lisa King · limpeza concluída",
    });
  });

  it("covers every alert kind the app can push", () => {
    for (const kind of Object.keys(ALERT_KIND_META) as Array<keyof typeof ALERT_KIND_META>) {
      const copy = buildNotificationCopy({ kind, customer: "Cliente Teste" }, nowMs);
      expect(copy.title.length, kind).toBeGreaterThan(3);
      expect(copy.title.length, kind).toBeLessThanOrEqual(64);
      expect(copy.body.length, kind).toBeGreaterThan(3);
      expect(copy.body.length, kind).toBeLessThanOrEqual(150);
    }
  });

  it("truncates long comments and long customer names", () => {
    const longComment = "A".repeat(200);
    const copy = buildNotificationCopy(
      {
        kind: "rev",
        customer: "Alexandra Johnson With A Very Long Name That Would Wrap",
        rating: 5,
        detail: longComment,
      },
      nowMs,
    );
    expect(copy.title.length).toBeLessThanOrEqual(64);
    expect(copy.body.length).toBeLessThanOrEqual(150);
    expect(copy.body.endsWith("…")).toBe(true);
  });

  it("builds the same copy from a schedule message and from an alert item", () => {
    const message: ParsedMessage = {
      id: "m1",
      t: nowMs,
      k: "newb",
      s: "New booking",
      cu: "Alexandra Johnson",
      bid: "91002",
      bk: {
        id: "91002",
        cu: "Alexandra Johnson",
        ph: "",
        day: "12/09/2026",
        st: 9 * 60,
        en: 11 * 60,
        ad: "",
        sv: "Standard Cleaning",
        fq: "",
        pr: ["Jennifer Payne"],
        to: "",
        pm: "",
      },
    };
    const alert: AlertItem = {
      id: "m1",
      t: nowMs,
      k: "newb",
      cu: "Alexandra Johnson",
      w: "Jennifer Payne",
      b: "91002",
      d: "Nova reserva confirmada",
      amt: "",
      day: "12/09/2026",
      st: 9 * 60,
      sv: "Standard Cleaning",
      pr: ["Jennifer Payne"],
    };

    expect(notificationCopyForMessage(message, nowMs)).toMatchObject({
      title: "✨ Nova reserva · Alexandra Johnson",
      body: "qua 09/12, 9:00am · Standard Cleaning · com Jennifer Payne",
      tab: "alertas",
    });
    expect(notificationCopyForAlert(alert, nowMs)).toMatchObject({
      title: "✨ Nova reserva · Alexandra Johnson",
      body: "qua 09/12, 9:00am · Standard Cleaning · com Jennifer Payne",
      tab: "alertas",
    });
  });

  it("adds the announcement icon only once", () => {
    expect(withAnnouncementIcon("Reunião de equipe")).toBe("📣 Reunião de equipe");
    expect(withAnnouncementIcon("📣 Reunião de equipe")).toBe("📣 Reunião de equipe");
  });
});
