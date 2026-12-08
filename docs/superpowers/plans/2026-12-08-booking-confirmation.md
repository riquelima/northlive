# Booking Confirmation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a persistent three-state confirmation control (Pendente, Confirmado, Cancelado) to every Agenda booking card, set by any authenticated user and shared across devices.

**Architecture:** Store a `confirmations` map on the existing `nl_state` row, keyed by the booking key (`id|dia`). A small `/api/ops/confirm` route updates it, `/api/live` delivers it to the app, and the Agenda card renders a three-button group outside the card's expand button.

**Tech Stack:** Next.js 15 route handlers, React 19, TypeScript, Tailwind CSS 4, Supabase REST storage with a local JSON fallback, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-08-booking-confirmation-design.md`

## Global Constraints

- Do not hide, unassign, cancel or change payment of a booking. The confirmation is an overlay.
- `pending` is represented by the absence of the key, never by a stored row.
- Only an authenticated session may write; `by` is the session e-mail and `at` is epoch ms.
- Touch targets are at least 44px; the three labels must fit at 320px.
- Never render the control inside the card's expand `<button>`.
- Keep the existing navy/cyan visual system and Portuguese copy.
- The production migration runs only after the code passes locally.

## Review Focus

1. **Concurrent writers:** two users setting different states for the same booking. Last write wins, but the UI must show the server's answer, not a stale optimistic value.
2. **Rescheduled booking:** the key includes the day, so a booking moved to another day starts Pendente instead of inheriting the old state.
3. **Legacy state:** a `nl_state` row or local JSON without `confirmations` must load as `{}` and render Pendente.
4. **Team session:** a team login can set a confirmation, and an unauthenticated request gets 401.
5. **320px width:** three 44px buttons with the longest label (“Confirmado”) must not overflow or clip.

---

### Task 1: Confirmation data model and persistence

**Files:**
- Modify: `src/lib/north-live/types.ts:205-219`
- Modify: `src/lib/server/store.ts:32-48,135-165,176-195`
- Test: `src/lib/server/__tests__/api-routes.test.ts`

**Interfaces:**
- Produces: `BookingConfirmationStatus = "confirmed" | "cancelled"`, `BookingConfirmation { status; by; at }`, `NorthLivePersistedState.confirmations: Record<string, BookingConfirmation>`.

- [ ] **Step 1: Write the failing legacy-state test**

In `api-routes.test.ts`, inside the existing describe, add:

```ts
it("loads legacy state without confirmations as an empty map", async () => {
  await fs.mkdir(path.dirname(dataFile), { recursive: true });
  await fs.writeFile(
    dataFile,
    JSON.stringify({ state: { messages: {}, paidManual: {}, hiddenBookings: {} } }),
  );
  const state = await loadState();
  expect(state.confirmations).toEqual({});
});
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `npx vitest run src/lib/server/__tests__/api-routes.test.ts -t "loads legacy state"`
Expected: FAIL because `state.confirmations` is `undefined`.

- [ ] **Step 3: Add the types**

In `types.ts`, before `NorthLivePersistedState`:

```ts
export type BookingConfirmationStatus = "confirmed" | "cancelled";

export interface BookingConfirmation {
  status: BookingConfirmationStatus;
  by: string;
  at: number;
}
```

Add to `NorthLivePersistedState`:

```ts
confirmations: Record<string, BookingConfirmation>;
```

- [ ] **Step 4: Map the field in the store**

In `createInitialState`, add `confirmations: {}`.
In `readSupabaseStateRow`, add:

```ts
confirmations:
  (row.confirmations as NorthLivePersistedState["confirmations"]) || {},
```

In `writeSupabaseStateRow` body, add `confirmations: finalState.confirmations,`.

- [ ] **Step 5: Run the test, typecheck and commit**

Run: `npx vitest run src/lib/server/__tests__/api-routes.test.ts -t "loads legacy state"`; expected PASS.
Run: `npm run typecheck`; expected exit 0.

```bash
git add src/lib/north-live/types.ts src/lib/server/store.ts src/lib/server/__tests__/api-routes.test.ts
git commit -m "feat(confirmations): persist booking confirmation state"
```

---

### Task 2: Confirmation API and live payload

**Files:**
- Create: `src/app/api/ops/confirm/route.ts`
- Modify: `src/app/api/live/route.ts:47-66`
- Test: `src/lib/server/__tests__/api-routes.test.ts`

**Interfaces:**
- Consumes: `confirmations`, `saveState`, `getServerSession`.
- Produces: `POST /api/ops/confirm` body `{ key: string; status: "pending" | "confirmed" | "cancelled" }`, response `{ ok: true; key; status; confirmation: BookingConfirmation | null }`.
- Produces: `LivePayload.confirmations` (Task 3 depends on it).

- [ ] **Step 1: Write the failing route tests**

Import `POST as confirmPost` from `@/app/api/ops/confirm/route` next to the other route imports. Add to the unauthenticated test:

```ts
const confirmRes = await confirmPost(
  new Request("http://localhost:3000/api/ops/confirm", {
    method: "POST",
    body: JSON.stringify({ key: "3767|12/07/2026", status: "confirmed" }),
  }),
);
expect(confirmRes.status).toBe(401);
```

Add a new test:

```ts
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
```

Add a team test:

```ts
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
```

- [ ] **Step 2: Run and confirm the import fails**

Run: `npx vitest run src/lib/server/__tests__/api-routes.test.ts -t "confirmation"`
Expected: FAIL because `@/app/api/ops/confirm/route` does not exist.

- [ ] **Step 3: Implement the route**

Create `src/app/api/ops/confirm/route.ts`:

```ts
import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/server/auth";
import { saveState } from "@/lib/server/store";
import type { BookingConfirmationStatus } from "@/lib/north-live/types";

const KEY_RX = /^.+\|\d{2}\/\d{2}\/\d{4}$/;
const STATUSES = new Set(["pending", "confirmed", "cancelled"]);

export async function POST(request: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { key?: string; status?: string };
    const key = String(body.key || "").trim();
    const status = String(body.status || "");
    if (!KEY_RX.test(key)) {
      return NextResponse.json({ error: "Chave da reserva inválida." }, { status: 400 });
    }
    if (!STATUSES.has(status)) {
      return NextResponse.json({ error: "Status inválido." }, { status: 400 });
    }

    const updated = await saveState((cur) => {
      const next = { ...cur.confirmations };
      if (status === "pending") {
        delete next[key];
      } else {
        next[key] = {
          status: status as BookingConfirmationStatus,
          by: session.email,
          at: Date.now(),
        };
      }
      return { ...cur, confirmations: next };
    });

    return NextResponse.json({
      ok: true,
      key,
      status,
      confirmation: updated.confirmations[key] ?? null,
    });
  } catch {
    return NextResponse.json(
      { error: "Erro ao atualizar confirmação." },
      { status: 400 },
    );
  }
}
```

- [ ] **Step 4: Expose it in `/api/live`**

Add `confirmations: state.confirmations,` to the JSON response.

- [ ] **Step 5: Run the tests and commit**

Run: `npx vitest run src/lib/server/__tests__/api-routes.test.ts`
Expected: PASS, including the new tests.
Run: `npm run typecheck`; expected exit 0.

```bash
git add src/app/api/ops/confirm/route.ts src/app/api/live/route.ts src/lib/server/__tests__/api-routes.test.ts
git commit -m "feat(confirmations): add the confirmation API and live payload"
```

---

### Task 3: Agenda control and optimistic state

**Files:**
- Modify: `src/components/north-live/NorthLiveApp.tsx:72-91,567-595,1013-1035`
- Modify: `src/components/north-live/AgendaView.tsx:40-53,64-100,341-440`

**Interfaces:**
- Consumes: `LivePayload.confirmations` and `POST /api/ops/confirm` from Task 2.
- Produces: `onSetConfirmation(key: string, status: "pending" | "confirmed" | "cancelled"): Promise<void>` passed to `AgendaView`.

- [ ] **Step 1: Extend the payload and props**

In `NorthLiveApp.tsx`:

```ts
import type {
  BookingConfirmation,
  // ...existing types
} from "@/lib/north-live/types";

interface LivePayload {
  // ...existing fields
  confirmations: Record<string, BookingConfirmation>;
}
```

In `AgendaView.tsx`:

```ts
interface AgendaViewProps {
  // ...existing props
  confirmations: Record<string, BookingConfirmation>;
  onSetConfirmation: (
    key: string,
    status: "pending" | "confirmed" | "cancelled",
  ) => Promise<void>;
}
```

- [ ] **Step 2: Add the optimistic handler**

In `NorthLiveApp`, next to `handleToggleHide`:

```ts
async function handleSetConfirmation(
  key: string,
  status: "pending" | "confirmed" | "cancelled",
) {
  const previous = data?.confirmations ?? {};
  const optimistic = { ...previous };
  if (status === "pending") {
    delete optimistic[key];
  } else {
    optimistic[key] = {
      status,
      by: session?.email ?? "",
      at: Date.now(),
    };
  }
  setData((prev) => (prev ? { ...prev, confirmations: optimistic } : prev));

  const res = await fetch("/api/ops/confirm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, status }),
  });
  if (!res.ok) {
    setData((prev) => (prev ? { ...prev, confirmations: previous } : prev));
    pushToast({
      id: `confirm-err-${Date.now()}`,
      title: "Não foi possível salvar",
      body: "A confirmação voltou ao estado anterior. Tente de novo.",
      color: "#D93636",
      targetTab: "agenda",
    });
    return;
  }

  const json = (await res.json()) as {
    confirmation: BookingConfirmation | null;
  };
  setData((prev) => {
    if (!prev) return prev;
    const next = { ...prev.confirmations };
    if (json.confirmation) next[key] = json.confirmation;
    else delete next[key];
    return { ...prev, confirmations: next };
  });
}
```

Pass `confirmations={data.confirmations}` and `onSetConfirmation={handleSetConfirmation}` to `AgendaView`.

- [ ] **Step 3: Render the three-state control**

At the top of `AgendaView.tsx`:

```ts
const CONFIRMATION_OPTIONS = [
  {
    id: "pending",
    label: "Pendente",
    active:
      "border-[#E2701A]/60 bg-[#E2701A]/15 text-[#B5540E] dark:text-[#FF9E57]",
  },
  {
    id: "confirmed",
    label: "Confirmado",
    active: "border-[#1F9D5A] bg-[#1F9D5A] text-white",
  },
  {
    id: "cancelled",
    label: "Cancelado",
    active: "border-[#D93636] bg-[#D93636] text-white",
  },
] as const;
```

Immediately after the closing `</button>` of the card summary and before `{isExpanded ? (`:

```tsx
<div className="px-3.5 pb-3">
  <div
    role="group"
    aria-label="Confirmação da reserva"
    className="grid grid-cols-3 gap-1.5"
  >
    {CONFIRMATION_OPTIONS.map((opt) => {
      const current = confirmations[o.k]?.status ?? "pending";
      const active = current === opt.id;
      return (
        <button
          key={opt.id}
          type="button"
          aria-pressed={active}
          onClick={() => void onSetConfirmation(o.k, opt.id)}
          className={`min-h-[44px] rounded-xl border text-[11px] font-bold nl-tap ${
            active
              ? opt.active
              : "border-[var(--nl-border)] bg-[var(--nl-surface)] text-[var(--nl-muted)]"
          }`}
        >
          {opt.label}
        </button>
      );
    })}
  </div>
  <p className="text-[10.5px] text-[var(--nl-muted)] mt-1 leading-snug">
    Só marca a confirmação da equipe; não altera a reserva.
  </p>
</div>
```

- [ ] **Step 4: Typecheck and commit**

Run: `npm run typecheck`; expected exit 0.

```bash
git add src/components/north-live/NorthLiveApp.tsx src/components/north-live/AgendaView.tsx
git commit -m "feat(confirmations): add the Agenda three-state control"
```

---

### Task 4: Browser verification, migration and deploy

**Files:**
- Verify: all files from Tasks 1–3.
- Production schema: `public.nl_state` in Supabase project `pyezsemdvyynwzyhpexx`.

**Interfaces:**
- Consumes: everything above.
- Produces: the feature in production.

- [ ] **Step 1: Run the full local checks**

Run: `npm run typecheck`.
Run: `npm test`.
Run: `npm run build`.
Expected: typecheck exit 0, all tests pass, build exit 0.

- [ ] **Step 2: Verify the UI against a local sandbox**

Start a file-backed dev server so the check does not write to production:

```bash
cp /tmp/north-live-data/north-live.json /tmp/north-live-confirm-test.json
NORTH_LIVE_DATA_DIR=/tmp/north-live-confirm-test \
SUPABASE_URL= SUPABASE_SERVICE_ROLE_KEY= \
ADMIN_EMAIL=admin@layout.test ADMIN_PASSWORD=local-layout-pass \
npm run dev -- -p 3053
```

In the browser at 320px: log in as `admin@layout.test` / `local-layout-pass`, open Agenda, click **Confirmado** on the first card. Expected: the button turns green and `aria-pressed="true"`. Reload; expected: still green. Click **Cancelado**; expected red. Reload; expected red. Click **Pendente**; expected cleared. Measure all three buttons: at least 44px tall and no page overflow.

- [ ] **Step 3: Apply the production migration**

Run against project `pyezsemdvyynwzyhpexx`:

```sql
alter table public.nl_state
  add column if not exists confirmations jsonb not null default '{}'::jsonb;
```

Verify: `select column_name, data_type, column_default from information_schema.columns where table_name='nl_state' and column_name='confirmations';`.

- [ ] **Step 4: Publish from a clean worktree**

The local branch has unrelated commits, so build a clean worktree from `origin/main`, copy the changed app files, run typecheck and tests, commit, and push to `main`. Verify the Vercel deployment reaches READY and `https://north-live.vercel.app/` returns 200.

- [ ] **Step 5: Production smoke check**

Open `https://north-live.vercel.app/` in the browser at 320px. Expected: login screen loads with no console error. Ask Henrique to log in and confirm one card; check `nl_state.confirmations` in Supabase contains the key with `by` and `at`.
