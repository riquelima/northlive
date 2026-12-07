import { NextResponse } from "next/server";
import type { LeadStatus } from "@/lib/north-live/types";
import { getServerSession } from "@/lib/server/auth";
import { saveState } from "@/lib/server/store";

const VALID_LEAD_STATUSES = new Set<LeadStatus>([
  "new",
  "contacted",
  "won",
  "lost",
]);

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Acesso restrito ao admin." }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    leadId?: string;
    leadStatus?: LeadStatus;
    commissionPct?: number;
  };

  const nextState = await saveState((cur) => {
    const updated = { ...cur };
    if (
      typeof body.leadId === "string" &&
      body.leadId.trim() &&
      body.leadStatus &&
      VALID_LEAD_STATUSES.has(body.leadStatus)
    ) {
      updated.leadStatuses = {
        ...(cur.leadStatuses || {}),
        [body.leadId.trim()]: body.leadStatus,
      };
    }
    if (
      typeof body.commissionPct === "number" &&
      Number.isFinite(body.commissionPct)
    ) {
      updated.commissionPct = Math.max(10, Math.min(90, Math.round(body.commissionPct)));
    }
    return updated;
  });

  return NextResponse.json({
    ok: true,
    leadStatuses: nextState.leadStatuses || {},
    commissionPct: nextState.commissionPct ?? 50,
  });
}
