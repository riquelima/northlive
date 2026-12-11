import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";

const mockCookieJar = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const val = mockCookieJar.get(name);
      return val ? { name, value: val } : undefined;
    },
    set: (name: string, value: string) => {
      mockCookieJar.set(name, value);
    },
    delete: (name: string) => {
      mockCookieJar.delete(name);
    },
  }),
}));

import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { GET as sessionGet } from "@/app/api/auth/session/route";
import { GET as liveGet } from "@/app/api/live/route";
import { POST as payPost } from "@/app/api/ops/pay/route";
import { POST as hidePost } from "@/app/api/ops/hide/route";
import { POST as confirmPost } from "@/app/api/ops/confirm/route";
import { POST as teamsPost } from "@/app/api/config/teams/route";
import { POST as recurringPost } from "@/app/api/config/recurring/route";
import { POST as usersPost } from "@/app/api/config/users/route";
import { POST as syncPost } from "@/app/api/sync/route";
import { POST as exportEnvPost } from "@/app/api/auth/google/export-env/route";
import { POST as tokenPost } from "@/app/api/auth/google/token/route";
import { POST as pushSubscribePost } from "@/app/api/push/subscribe/route";
import { POST as pushBroadcastPost } from "@/app/api/push/broadcast/route";
import { isHttpsRequest } from "@/lib/server/origin";
import {
  SESSION_COOKIE_NAME,
  createSessionToken,
  hashPassword,
} from "@/lib/server/auth";
import { sendWhatsAppGroupMessage } from "@/lib/server/uazapi";
import {
  buildSupabaseHeaders,
  loadManagedUsers,
  loadPushSubscriptions,
  loadState,
  saveManagedUser,
  saveOAuthTokens,
} from "@/lib/server/store";

describe("North Live API routes integration", () => {
  const dataFile = path.join(process.cwd(), ".data", "north-live.json");

  beforeEach(async () => {
    mockCookieJar.clear();
    process.env.ADMIN_EMAIL = "northcleaningatl@gmail.com";
    process.env.ADMIN_PASSWORD = "test-admin-password";
    process.env.SESSION_SECRET = "test-integration-secret";
    process.env.GOOGLE_CLIENT_ID = "test-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.GOOGLE_REFRESH_TOKEN;
    await fs.rm(dataFile, { force: true });
    await saveManagedUser({
      email: "equipe@teste.com",
      passwordHash: hashPassword("team123"),
      role: "team",
      createdAt: Date.now(),
    });
  });

  it("rejects unauthenticated requests to /api/live and /api/ops/pay", async () => {
    const liveRes = await liveGet(new Request("http://localhost:3000/api/live"));
    expect(liveRes.status).toBe(401);

    const payRes = await payPost(
      new Request("http://localhost:3000/api/ops/pay", {
        method: "POST",
        body: JSON.stringify({ key: "1|12/07/2026", entry: { a: "100", v: "Zelle", t: 1 } }),
      }),
    );
    expect(payRes.status).toBe(401);

    const confirmRes = await confirmPost(
      new Request("http://localhost:3000/api/ops/confirm", {
        method: "POST",
        body: JSON.stringify({ key: "3767|12/07/2026", status: "confirmed" }),
      }),
    );
    expect(confirmRes.status).toBe(401);
  });

  it("loads legacy state without confirmations as an empty map", async () => {
    await fs.mkdir(path.dirname(dataFile), { recursive: true });
    await fs.writeFile(
      dataFile,
      JSON.stringify({ state: { messages: {}, paidManual: {}, hiddenBookings: {} } }),
    );
    const state = await loadState();
    expect(state.confirmations).toEqual({});
  });

  it("persists booking confirmations, exposes them in /api/live and clears to pending", async () => {
    await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: "northcleaningatl@gmail.com",
          password: "test-admin-password",
        }),
      }),
    );

    const key = "3767|12/07/2026";
    const setRes = await confirmPost(
      new Request("http://localhost:3000/api/ops/confirm", {
        method: "POST",
        body: JSON.stringify({ key, status: "confirmed" }),
      }),
    );
    expect(setRes.status).toBe(200);
    const setJson = (await setRes.json()) as {
      confirmation: { status: string; by: string; at: number };
    };
    expect(setJson.confirmation).toMatchObject({
      status: "confirmed",
      by: "northcleaningatl@gmail.com",
    });
    expect(typeof setJson.confirmation.at).toBe("number");

    const liveJson = (await (
      await liveGet(new Request("http://localhost:3000/api/live"))
    ).json()) as { confirmations: Record<string, { status: string }> };
    expect(liveJson.confirmations[key]).toMatchObject({ status: "confirmed" });

    const cancelRes = await confirmPost(
      new Request("http://localhost:3000/api/ops/confirm", {
        method: "POST",
        body: JSON.stringify({ key, status: "cancelled" }),
      }),
    );
    expect(cancelRes.status).toBe(200);

    const clearRes = await confirmPost(
      new Request("http://localhost:3000/api/ops/confirm", {
        method: "POST",
        body: JSON.stringify({ key, status: "pending" }),
      }),
    );
    expect(clearRes.status).toBe(200);
    const clearJson = (await clearRes.json()) as { confirmation: null };
    expect(clearJson.confirmation).toBeNull();

    const afterJson = (await (
      await liveGet(new Request("http://localhost:3000/api/live"))
    ).json()) as { confirmations: Record<string, unknown> };
    expect(afterJson.confirmations[key]).toBeUndefined();

    const badKey = await confirmPost(
      new Request("http://localhost:3000/api/ops/confirm", {
        method: "POST",
        body: JSON.stringify({ key: "sem-dia", status: "confirmed" }),
      }),
    );
    expect(badKey.status).toBe(400);

    const badStatus = await confirmPost(
      new Request("http://localhost:3000/api/ops/confirm", {
        method: "POST",
        body: JSON.stringify({ key, status: "talvez" }),
      }),
    );
    expect(badStatus.status).toBe(400);
  });

  it("allows a team session to confirm a booking", async () => {
    await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "equipe@teste.com", password: "team123" }),
      }),
    );
    const res = await confirmPost(
      new Request("http://localhost:3000/api/ops/confirm", {
        method: "POST",
        body: JSON.stringify({ key: "1534|12/07/2026", status: "confirmed" }),
      }),
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { confirmation: { by: string } };
    expect(json.confirmation.by).toBe("equipe@teste.com");
  });

  it("authenticates admin, persists manual payment, hidden state, teams, and recurring rules", async () => {
    const loginRes = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: "northcleaningatl@gmail.com",
          password: "test-admin-password",
        }),
      }),
    );
    expect(loginRes.status).toBe(200);

    const sessionRes = await sessionGet(
      new Request("http://localhost:3000/api/auth/session"),
    );
    const sessionJson = (await sessionRes.json()) as {
      authenticated: boolean;
      user: { email: string; role: string };
      oauthConfigured: boolean;
    };
    expect(sessionJson.authenticated).toBe(true);
    expect(sessionJson.user.role).toBe("admin");
    expect(sessionJson.oauthConfigured).toBe(true);

    // Save Zelle manual payment
    const payRes = await payPost(
      new Request("http://localhost:3000/api/ops/pay", {
        method: "POST",
        body: JSON.stringify({
          key: "3767|12/07/2026",
          entry: { a: "250", v: "Zelle", t: Date.now() },
        }),
      }),
    );
    expect(payRes.status).toBe(200);

    // Hide a cleaning
    const hideRes = await hidePost(
      new Request("http://localhost:3000/api/ops/hide", {
        method: "POST",
        body: JSON.stringify({ key: "1534|12/07/2026", hide: true }),
      }),
    );
    expect(hideRes.status).toBe(200);

    // Save cleaner teams mapping
    const teamsRes = await teamsPost(
      new Request("http://localhost:3000/api/config/teams", {
        method: "POST",
        body: JSON.stringify({ map: { "Maria Silva": "Equipe 2" } }),
      }),
    );
    expect(teamsRes.status).toBe(200);

    // Save custom recurring rule
    const recRes = await recurringPost(
      new Request("http://localhost:3000/api/config/recurring", {
        method: "POST",
        body: JSON.stringify({
          items: [{ id: "g1", cu: "Guadalupe Zamudio", wd: 2, st: 540 }],
        }),
      }),
    );
    expect(recRes.status).toBe(200);

    // Verify /api/live reflects all persisted state + generated recurring entry
    const liveRes = await liveGet(new Request("http://localhost:3000/api/live"));
    expect(liveRes.status).toBe(200);
    const liveJson = (await liveRes.json()) as {
      paidManual: Record<string, { a: string; v: string }>;
      hiddenBookings: Record<string, number>;
      teams: Record<string, string>;
      recurring: Array<{ cu: string }>;
      O: Record<string, { cu: string; rec?: number }>;
    };
    expect(liveJson.paidManual["3767|12/07/2026"]).toMatchObject({
      a: "250.00",
      v: "Zelle",
    });
    expect(liveJson.hiddenBookings["1534|12/07/2026"]).toBe(1);
    expect(liveJson.teams["Maria Silva"]).toBe("Equipe 2");
    expect(liveJson.recurring[0].cu).toBe("Guadalupe Zamudio");
    expect(
      Object.values(liveJson.O).some(
        (b) => b.cu === "Guadalupe Zamudio" && b.rec === 1,
      ),
    ).toBe(true);

    // Clean up local test file & verify logout clears session
    await logoutPost();
    const afterLogout = await liveGet(new Request("http://localhost:3000/api/live"));
    expect(afterLogout.status).toBe(401);
    await fs.rm(dataFile, { force: true });
  });

  it("gives managed users the same access as the admin", async () => {
    const teamLogin = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "equipe@teste.com", password: "team123" }),
      }),
    );
    expect(teamLogin.status).toBe(200);

    const recRes = await recurringPost(
      new Request("http://localhost:3000/api/config/recurring", {
        method: "POST",
        body: JSON.stringify({ items: [] }),
      }),
    );
    expect(recRes.status).not.toBe(403);

    const exportRes = await exportEnvPost();
    expect(exportRes.status).not.toBe(403);

    const tokenRes = await tokenPost(
      new Request("http://localhost:3000/api/auth/google/token", {
        method: "POST",
        body: JSON.stringify({ refreshToken: "1//abc" }),
      }),
    );
    expect(tokenRes.status).not.toBe(403);
  });

  it("keeps the Gmail integration exclusive to the configured admin", async () => {
    await saveOAuthTokens({
      email: "contact@northcleaningatl.com",
      clientId: "test-client-id",
      refreshToken: "1//admin-only-token",
      accessToken: null,
      expiresAt: null,
      scope: null,
      updatedAt: Date.now(),
    });

    const adminLogin = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: "northcleaningatl@gmail.com",
          password: "test-admin-password",
        }),
      }),
    );
    expect(adminLogin.status).toBe(200);

    const createRes = await usersPost(
      new Request("http://localhost:3000/api/config/users", {
        method: "POST",
        body: JSON.stringify({ email: "nova@teste.com", password: "senha123" }),
      }),
    );
    expect(createRes.status).toBe(200);
    const created = (await loadManagedUsers()).find((u) => u.email === "nova@teste.com");
    expect(created?.role).toBe("admin");

    const newUserLogin = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "nova@teste.com", password: "senha123" }),
      }),
    );
    expect(newUserLogin.status).toBe(200);

    const syncRes = await syncPost(
      new Request("http://localhost:3000/api/sync", {
        method: "POST",
        body: JSON.stringify({ full: false }),
      }),
    );
    expect(syncRes.status).not.toBe(403);

    const teamLive = (await (
      await liveGet(new Request("http://localhost:3000/api/live?poll=1"))
    ).json()) as { user: { role: string }; gmailEmail: string | null };
    expect(teamLive.user.role).toBe("admin");
    expect(teamLive.gmailEmail).toBe("contact@northcleaningatl.com");

    // Managed accounts keep full admin access.
    await saveManagedUser({
      email: "antigo@teste.com",
      passwordHash: hashPassword("senha123"),
      role: "admin",
      createdAt: Date.now(),
    });
    mockCookieJar.set(
      SESSION_COOKIE_NAME,
      createSessionToken({ email: "antigo@teste.com", role: "admin" }),
    );
    const legacySession = (await (
      await sessionGet(new Request("http://localhost:3000/api/auth/session"))
    ).json()) as { user: { role: string } };
    expect(legacySession.user.role).toBe("admin");

    await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: "northcleaningatl@gmail.com",
          password: "test-admin-password",
        }),
      }),
    );
    const adminLive = (await (
      await liveGet(new Request("http://localhost:3000/api/live"))
    ).json()) as { user: { role: string }; gmailEmail: string | null };
    expect(adminLive.user.role).toBe("admin");
    expect(adminLive.gmailEmail).toBe("contact@northcleaningatl.com");
  });

  it("allows admin to export GOOGLE_REFRESH_TOKEN snippet and detects HTTP vs HTTPS origin", async () => {
    expect(isHttpsRequest(new Request("http://192.168.15.14:3000/api/live"))).toBe(false);
    expect(
      isHttpsRequest(
        new Request("http://localhost:3000/api/live", {
          headers: { "x-forwarded-proto": "https", "x-forwarded-host": "north.vercel.app" },
        }),
      ),
    ).toBe(true);

    await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "northcleaningatl@gmail.com", password: "test-admin-password" }),
      }),
    );
    await saveOAuthTokens({
      email: "contact@northcleaningatl.com",
      clientId: "test-client-id",
      refreshToken: "1//non-expiring-token",
      accessToken: null,
      expiresAt: null,
      scope: null,
      updatedAt: Date.now(),
    });

    const exportRes = await exportEnvPost();
    expect(exportRes.status).toBe(200);
    const json = (await exportRes.json()) as { envSnippet: string };
    expect(json.envSnippet).toBe("GOOGLE_REFRESH_TOKEN=1//non-expiring-token");
    await fs.rm(dataFile, { force: true });
  });

  it("requires authentication on /api/push/subscribe and persists valid subscriptions", async () => {
    const sampleSub = {
      endpoint: "https://web.push.apple.com/QTestEndpoint123",
      keys: {
        p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
        auth: "tBHItJI5svbpez7KI4CCXg",
      },
    };

    const unauthRes = await pushSubscribePost(
      new Request("http://localhost:3050/api/push/subscribe", {
        method: "POST",
        body: JSON.stringify({ subscription: sampleSub }),
      }),
    );
    expect(unauthRes.status).toBe(401);

    await loginPost(
      new Request("http://localhost:3050/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "northcleaningatl@gmail.com", password: "test-admin-password" }),
      }),
    );

    const badRes = await pushSubscribePost(
      new Request("http://localhost:3050/api/push/subscribe", {
        method: "POST",
        body: JSON.stringify({ subscription: { endpoint: "" } }),
      }),
    );
    expect(badRes.status).toBe(400);

    const okRes = await pushSubscribePost(
      new Request("http://localhost:3050/api/push/subscribe", {
        method: "POST",
        headers: { "user-agent": "iPhone Safari PWA" },
        body: JSON.stringify({ subscription: sampleSub }),
      }),
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ ok: true });

    const saved = await loadPushSubscriptions();
    expect(saved).toHaveLength(1);
    expect(saved[0]?.endpoint).toBe(sampleSub.endpoint);
    expect(saved[0]?.userEmail).toBe("northcleaningatl@gmail.com");

    await fs.rm(dataFile, { force: true });
  });

  it("builds Supabase REST headers properly for both sb_secret_ and legacy service_role JWTs", () => {
    const modernHeaders = buildSupabaseHeaders("sb_secret_4H8sKexample123");
    expect(modernHeaders.apikey).toBe("sb_secret_4H8sKexample123");
    expect(modernHeaders.Authorization).toBeUndefined();

    const legacyHeaders = buildSupabaseHeaders("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig");
    expect(legacyHeaders.apikey).toBe("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig");
    expect(legacyHeaders.Authorization).toBe("Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig");
  });

  it("seeds initial nl_state row on Supabase without deadlocking", async () => {
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "sb_secret_test_key";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("[]", { status: 200 }))
      .mockResolvedValueOnce(new Response("[]", { status: 200 }))
      .mockResolvedValueOnce(new Response("", { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    try {
      const state = await loadState();
      expect(state.gmailConnected).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(3);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("allows admins to broadcast team notifications via /api/push/broadcast and persists to Alertas", async () => {
    const unauthRes = await pushBroadcastPost(
      new Request("http://localhost:3050/api/push/broadcast", {
        method: "POST",
        body: JSON.stringify({ title: "Aviso", message: "Chave alterada" }),
      }),
    );
    expect(unauthRes.status).toBe(401);

    await loginPost(
      new Request("http://localhost:3050/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "equipe@teste.com", password: "team123" }),
      }),
    );
    const teamRes = await pushBroadcastPost(
      new Request("http://localhost:3050/api/push/broadcast", {
        method: "POST",
        body: JSON.stringify({ title: "Aviso", message: "Chave alterada" }),
      }),
    );
    expect(teamRes.status).toBe(200);

    await loginPost(
      new Request("http://localhost:3050/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: "northcleaningatl@gmail.com",
          password: "test-admin-password",
        }),
      }),
    );

    const emptyRes = await pushBroadcastPost(
      new Request("http://localhost:3050/api/push/broadcast", {
        method: "POST",
        body: JSON.stringify({ title: "Aviso", message: "   " }),
      }),
    );
    expect(emptyRes.status).toBe(400);

    const okRes = await pushBroadcastPost(
      new Request("http://localhost:3050/api/push/broadcast", {
        method: "POST",
        body: JSON.stringify({
          title: "Mudança de portão",
          message: "Código novo: #4421",
          audience: "team",
        }),
      }),
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as { ok: boolean; id: string; audience: string };
    expect(okJson.ok).toBe(true);
    expect(okJson.id).toMatch(/^notice-/);
    expect(okJson.audience).toBe("team");

    const liveRes = await liveGet(new Request("http://localhost:3050/api/live"));
    expect(liveRes.status).toBe(200);
    const liveJson = (await liveRes.json()) as {
      AL: Array<{ id: string; k: string; cu: string; d: string }>;
    };
    const posted = liveJson.AL.find((a) => a.id === okJson.id);
    expect(posted).toMatchObject({
      id: okJson.id,
      k: "notice",
      cu: "Mudança de portão",
      d: "Código novo: #4421",
    });

    await fs.rm(dataFile, { force: true });
  });

  afterEach(async () => {
    delete process.env.UAZAPI_URL;
    delete process.env.UAZAPI_TOKEN;
    delete process.env.UAZAPI_WHATSAPP_GROUP_ID;
    vi.unstubAllGlobals();
    await fs.rm(dataFile, { force: true });
  });

  it("sends WhatsApp group notice via UAZAPI when /api/push/broadcast is called and handles failures gracefully", async () => {
    process.env.UAZAPI_URL = "https://intelektus2.uazapi.com";
    process.env.UAZAPI_TOKEN = "test-uazapi-token";
    process.env.UAZAPI_WHATSAPP_GROUP_ID = "120363335088702159@g.us";

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await loginPost(
      new Request("http://localhost:3050/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: "northcleaningatl@gmail.com",
          password: "test-admin-password",
        }),
      }),
    );

    const okRes = await pushBroadcastPost(
      new Request("http://localhost:3050/api/push/broadcast", {
        method: "POST",
        body: JSON.stringify({
          title: "Aviso Geral",
          message: "Conferir chaves na van",
          audience: "all",
        }),
      }),
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as {
      ok: boolean;
      whatsapp: { configured: boolean; ok: boolean; error?: string };
    };
    expect(okJson.ok).toBe(true);
    expect(okJson.whatsapp).toEqual({ configured: true, ok: true });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://intelektus2.uazapi.com/send/text");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).token).toBe("test-uazapi-token");
    expect(JSON.parse(String(init.body))).toEqual({
      number: "120363335088702159@g.us",
      text: "📢 *Aviso Geral*\n\nConferir chaves na van",
    });

    fetchMock.mockResolvedValueOnce(
      new Response("gateway timeout", { status: 502 }),
    );
    const failWaRes = await pushBroadcastPost(
      new Request("http://localhost:3050/api/push/broadcast", {
        method: "POST",
        body: JSON.stringify({
          title: "",
          message: "Segundo aviso",
        }),
      }),
    );
    expect(failWaRes.status).toBe(200);
    const failWaJson = (await failWaRes.json()) as {
      ok: boolean;
      whatsapp: { configured: boolean; ok: boolean; error?: string };
    };
    expect(failWaJson.ok).toBe(true);
    expect(failWaJson.whatsapp.configured).toBe(true);
    expect(failWaJson.whatsapp.ok).toBe(false);
    expect(failWaJson.whatsapp.error).toContain("UAZAPI HTTP 502");

    delete process.env.UAZAPI_TOKEN;
    const unconfigured = await sendWhatsAppGroupMessage({ message: "Sem config" });
    expect(unconfigured).toMatchObject({ configured: false, ok: false });

    await fs.rm(dataFile, { force: true });
  });
});
