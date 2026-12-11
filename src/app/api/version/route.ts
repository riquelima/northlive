import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const sha =
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.NEXT_PUBLIC_APP_VERSION ||
    "dev";
  return NextResponse.json(
    { version: sha.slice(0, 12), sha: sha.slice(0, 12) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
