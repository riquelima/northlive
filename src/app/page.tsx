import React from "react";
import { NorthLiveApp } from "@/components/north-live/NorthLiveApp";
import { getServerSession } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getServerSession();
  return (
    <NorthLiveApp
      initialSession={
        session ? { email: session.email, role: session.role } : null
      }
    />
  );
}
