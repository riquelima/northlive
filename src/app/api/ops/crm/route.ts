import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server/auth";
import { saveState, withActivity } from "@/lib/server/store";

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Acesso restrito ao admin." }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    commissionPct?: number;
  };

  const nextState = await saveState((cur) => {
    const updated = { ...cur };
    if (
      typeof body.commissionPct === "number" &&
      Number.isFinite(body.commissionPct)
    ) {
      updated.commissionPct = Math.max(10, Math.min(90, Math.round(body.commissionPct)));
      return withActivity(
        updated,
        session.email,
        "repasse",
        `${updated.commissionPct}%`,
      );
    }
    return updated;
  });

  return NextResponse.json({
    ok: true,
    commissionPct: nextState.commissionPct ?? 50,
  });
}
