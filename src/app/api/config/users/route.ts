import { NextResponse } from "next/server";
import { hashPassword } from "@/lib/server/auth";
import { getServerSession } from "@/lib/server/auth";
import { saveState, withActivity } from "@/lib/server/store";
import {
  deleteManagedUser,
  deletePushSubscription,
  loadManagedUsers,
  loadPushSubscriptions,
  saveManagedUser,
} from "@/lib/server/store";
import type { ManagedUserPublic } from "@/lib/north-live/types";

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function toPublic(users: Awaited<ReturnType<typeof loadManagedUsers>>): ManagedUserPublic[] {
  return users.map((u) => ({ email: u.email, role: u.role, createdAt: u.createdAt }));
}

function actorEmail(session: { email: string } | null): string {
  return session?.email || "sistema";
}

async function requireAdmin(): Promise<boolean> {
  const session = await getServerSession();
  return Boolean(session && session.role === "admin");
}

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Acesso restrito ao admin." }, { status: 403 });
  }
  return NextResponse.json({ users: toPublic(await loadManagedUsers()) });
}

export async function POST(request: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Acesso restrito ao admin." }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    email?: string;
    password?: string;
  };
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");

  if (!EMAIL_RX.test(email)) {
    return NextResponse.json({ error: "Informe um e-mail válido." }, { status: 400 });
  }
  if (password.length < 6) {
    return NextResponse.json(
      { error: "A senha precisa ter pelo menos 6 caracteres." },
      { status: 400 },
    );
  }
  const adminEmail = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  if (email === adminEmail) {
    return NextResponse.json(
      { error: "Esse e-mail já é o administrador principal." },
      { status: 400 },
    );
  }

  const existing = await loadManagedUsers();
  if (existing.some((u) => u.email === email)) {
    return NextResponse.json(
      { error: "Já existe um usuário com esse e-mail." },
      { status: 409 },
    );
  }

  await saveManagedUser({
    email,
    passwordHash: hashPassword(password),
    // Created accounts have the same access as the administrator.
    role: "admin",
    createdAt: Date.now(),
  });
  const actor = actorEmail(await getServerSession());
  await saveState((cur) =>
    withActivity(cur, actor, "usuario_criado", email),
  ).catch(() => undefined);

  return NextResponse.json({ ok: true, users: toPublic(await loadManagedUsers()) });
}

export async function DELETE(request: Request) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Acesso restrito ao admin." }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as { email?: string };
  const email = String(body.email || "").trim().toLowerCase();
  const adminEmail = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  if (!email || email === adminEmail) {
    return NextResponse.json(
      { error: "Não é possível remover esse usuário." },
      { status: 400 },
    );
  }

  await deleteManagedUser(email);
  const actor = actorEmail(await getServerSession());
  await saveState((cur) =>
    withActivity(cur, actor, "usuario_removido", email),
  ).catch(() => undefined);
  const subs = await loadPushSubscriptions();
  await Promise.all(
    subs
      .filter((s) => s.userEmail.toLowerCase() === email)
      .map((s) => deletePushSubscription(s.endpoint)),
  );
  return NextResponse.json({ ok: true, users: toPublic(await loadManagedUsers()) });
}
