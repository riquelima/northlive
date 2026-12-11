import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server/auth";
import { loadState } from "@/lib/server/store";

export const runtime = "nodejs";

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export async function GET(request: Request) {
  const session = await getServerSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json(
      { error: "Acesso restrito ao administrador." },
      { status: 403 },
    );
  }

  const state = await loadState();
  const format = new URL(request.url).searchParams.get("format");
  const leads = Object.values(state.messages)
    .filter((msg) => msg.k === "lead")
    .sort((a, b) => a.t - b.t);

  if (format === "csv") {
    const header = ["id", "data", "nome", "origem", "telefone", "resumo", "status_ligacao"];
    const lines = leads.map((lead) =>
      [
        lead.id,
        new Date(lead.t).toISOString(),
        lead.cu,
        lead.who,
        lead.ph || "",
        lead.d || "",
        lead.call?.status || "",
      ]
        .map(csvCell)
        .join(","),
    );
    const body = "\uFEFF" + [header.join(","), ...lines].join("\r\n");
    return new NextResponse(body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition":
          'attachment; filename="north-live-leads.csv"',
      },
    });
  }

  const payload = {
    exportedAt: new Date().toISOString(),
    exportedBy: session.email,
    config: {
      teams: state.teams,
      recurring: state.recurring,
      paidManual: state.paidManual,
      hiddenBookings: state.hiddenBookings,
      confirmations: state.confirmations,
      commissionPct: state.commissionPct ?? 50,
    },
    activity: state.activity || [],
    leads: leads.map((lead) => ({
      id: lead.id,
      at: new Date(lead.t).toISOString(),
      name: lead.cu,
      source: lead.who,
      phone: lead.ph || null,
      summary: lead.d || "",
      call: lead.call || null,
    })),
    bookings: Object.values(state.messages).filter((m) => m.bk).length,
  };

  return NextResponse.json(payload, {
    headers: {
      "Content-Disposition": 'attachment; filename="north-live-backup.json"',
    },
  });
}
