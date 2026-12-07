import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server/auth";
import { loadOAuthTokens } from "@/lib/server/store";

export async function POST() {
  const session = await getServerSession();
  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "Acesso restrito ao administrador." }, { status: 403 });
  }

  const tokens = await loadOAuthTokens();
  if (!tokens?.refreshToken) {
    return NextResponse.json(
      { error: "Nenhum Refresh Token salvo ainda." },
      { status: 404 },
    );
  }

  return NextResponse.json({
    refreshToken: tokens.refreshToken,
    envSnippet: `GOOGLE_REFRESH_TOKEN=${tokens.refreshToken}`,
  });
}
