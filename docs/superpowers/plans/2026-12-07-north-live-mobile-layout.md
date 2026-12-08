# North Live Mobile Layout Refinement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` for native execution or `subagent-driven-development` for subagent-driven execution. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the existing North Live interface legible and operable from 320px phones through the 520px app shell, including short landscape, without changing operational behavior.

**Architecture:** Keep the existing centered 520px app shell and visual system. Make the shared shell responsive first, then reflow dense screen components and settings sheets using the same breakpoints and spacing rhythm. Use rendered Chromium viewport checks for layout evidence; do not add a UI test dependency.

**Tech Stack:** Next.js 15, React 19, TypeScript, Tailwind CSS 4, existing browser MCP for responsive visual checks, Vitest for current tests.

**Spec:** `docs/superpowers/specs/2026-12-07-north-live-mobile-layout-design.md`

## Global Constraints

- Preserve the current North Cleaning navy/cyan brand, Poppins, status colors, theme tokens, destinations, and operational data.
- Keep the app shell at `max-width: 520px`, centered on wider viewports.
- Target 320, 360, 375, 430, and 520px, plus a short landscape viewport of 667×375.
- Keep page-level horizontal overflow at zero; intentional day/filter rails must indicate continuation and remain touch-scrollable.
- Maintain touch targets of at least 44×44px and respect safe areas on all four edges.
- Dynamic customer/cleaner names must remain readable in Agenda cards at 320px; never use global `nowrap` or `break-all`.
- Do not change data fetching, integrations, auth, push, payment logic, or the user's existing zoom behavior.
- Do not add dependencies.
- **Do not commit or push any changes until Henrique explicitly approves the finished implementation.**

## Review Focus

1. At 320px, the fixed header squeezes the brand/status, and Agenda names collapse. Test the header and every visible Agenda card at 320px.
2. At 667×375, fixed chrome can consume most of the first viewport. Test the compact landscape header with the bottom bar and a notice present.
3. Hidden horizontal rails can make later dates or filters undiscoverable. Test the day rail and all alert-type filters for an obvious continuation cue and full reachability.
4. Three-column metric cards and the commission percentage control can wrap or clip at 320px. Test labels, currency values, and all five percentage choices in Week, Finance, and Quality.
5. Settings sheets can hide content behind safe areas or the keyboard. Test both settings sheets at 320px portrait and short landscape.

---

### Task 1: Responsive app shell and navigation

**Files:**
- Modify: `src/components/north-live/NorthLiveApp.tsx`
- Modify: `src/app/globals.css`

**Interfaces:**
- Consumes: Existing session, day strip, loading/toast state, and bottom-tab data.
- Produces: The same shell and navigation, with compact header behavior and width-safe labels.

- [x] **Step 1: Record baseline geometry** using the connected browser at 320px and 667×375. Confirm the current header title wrap, clipped live-status line, header height, and nav label widths.
- [x] **Step 2: Reflow the header** so the brand title stays intact, live status remains meaningful, and text labels on secondary header actions yield to icon-only presentation before any control target shrinks. Keep `aria-label` values on icon controls.
- [x] **Step 3: Compact fixed chrome for short landscape** while keeping day selection reachable; use safe-area-aware inline padding and retain the five bottom destinations.
- [x] **Step 4: Stabilize bottom-tab labels and shell gutters** so labels remain single-line, controls remain at least 44px, and the main scroll area clears the fixed bar.
- [x] **Step 5: Verify the shell** at 320, 360, 375, 430, 520, and 667×375. Expected: no document-level horizontal overflow; header title and nav labels do not collide; day rail remains usable; final main content can scroll above the bar.

### Task 2: Agenda and Week card reflow

**Files:**
- Modify: `src/components/north-live/AgendaView.tsx`
- Modify: `src/components/north-live/WeekOverviewView.tsx`

**Interfaces:**
- Consumes: Existing booking, status, payment, and team props.
- Produces: The same cards and actions, with readable dynamic names and responsive summaries.

- [x] **Step 1: Capture baseline Agenda and Week screenshots** at 320px and 375px, including long visible client/cleaner names and the status badge row.
- [x] **Step 2: Reflow Agenda booking cards** at narrow widths so time and status stay prominent while customer and cleaner names receive usable width and can wrap naturally instead of collapsing behind the fixed status pill.
- [x] **Step 3: Reflow Agenda status/team filters and Week rows/summary metrics** so controls remain discoverable, and time, client, cleaner, price, and unassigned state remain distinct; use two-column metrics when three columns are too narrow.
- [x] **Step 4: Verify Agenda and Week** at 320, 375, 430, and 520px. Expected: no clipped customer/cleaner names in Agenda at 320px; booking actions and all summary information remain reachable; long values do not force page overflow.

### Task 3: Alerts, payments, finance, and quality density

**Files:**
- Modify: `src/components/north-live/AlertsAndPaymentsView.tsx`
- Modify: `src/components/north-live/FinancialHubView.tsx`
- Modify: `src/components/north-live/QualityHubView.tsx`
- Modify: `src/components/north-live/ReviewsView.tsx`

**Interfaces:**
- Consumes: Existing alert list, payment totals, payroll, ranking, review data, and filter state.
- Produces: The same lists, order, and filters, with responsive filter controls and metric groups.

- [x] **Step 1: Capture baseline screenshots** at 320px for Alertas, Pagamentos, Financeiro, and Qualidade; note filter count, card order, and metric labels.
- [x] **Step 2: Adapt alert/payment filter presentation** without removing any alert kind or changing newest-first ordering. The 29-category filter does not fit within the 520px app shell, so use one native filter control throughout this shell.
- [x] **Step 3: Reflow KPI and ranking metric groups** from three columns to a readable narrow layout when their available container width is insufficient; preserve every amount and metric.
- [x] **Step 4: Reflow Finance controls** so its three sub-tabs remain single-line, all five commission choices fit without horizontal clipping, and client/cleaner names remain readable in Radar and Folha.
- [x] **Step 5: Keep long alert/review titles and details readable** with natural wrapping or deliberate accessible disclosure; retain swipe dismissal and make link hit boxes at least 44px tall.
- [x] **Step 6: Correct the single stale Finance integration sentence** that still says payment pushes are admin-only; do not rewrite other copy or notification behavior.
- [x] **Step 7: Verify all four screens** at 320, 375, 430, and 520px in both light and dark themes. Expected: all filters and commission choices are discoverable, list order is unchanged, and no card text collides with its timestamp or controls.

### Task 3b: Native pull-to-refresh and settings entry points

**Files:**
- Modify: `src/components/north-live/NorthLiveApp.tsx`
- Modify: `src/components/north-live/AdminGoogleModal.tsx`
- Modify: `src/app/globals.css`

**Interfaces:**
- Consumes: Existing live fetch, Gmail connection state, settings sheet, and TeamsModal.
- Produces: A one-action header, pull-to-refresh in the main scroller, and team management reachable from settings.

- [x] **Step 1: Remove the header refresh and teams buttons.** Keep only the settings control in the header; no operational action is lost.
- [x] **Step 2: Add native pull-to-refresh** to the top of the main scroller with a progress indicator, a 64px trigger, a visible refreshing state, and a fresh `/api/live?poll=1` fetch on release.
- [x] **Step 3: Move team management into settings** with a 44px "Configurar equipes" entry that closes the settings sheet before opening TeamsModal.
- [x] **Step 4: Verify the gesture and entry point** at 320px and 667×375, light and dark. Expected: the gesture only engages at scroll top, the indicator tracks the pull, the request fires once, and only one sheet is open at a time.

### Task 4: Settings and Teams sheets

**Files:**
- Modify: `src/components/north-live/AdminGoogleModal.tsx`
- Modify: `src/components/north-live/TeamsModal.tsx`

**Interfaces:**
- Consumes: Existing Gmail, user, recurring, notification, and team state/actions.
- Produces: Same settings and team management, safely laid out in short portrait and landscape.

- [x] **Step 1: Capture baseline sheet screenshots** at 320px portrait and 667×375 landscape.
- [x] **Step 2: Reflow sheet headers, user rows, form controls, and team rows** so long emails/names do not squeeze inputs or close buttons; preserve visible labels and minimum touch targets.
- [x] **Step 3: Verify sheet scrolling and safe areas** at both sizes. Expected: header/close/save actions stay reachable, the final form row is not hidden by the home indicator, and horizontal page overflow remains zero.

### Task 5: Cross-screen verification

**Files:**
- Verify all files changed in Tasks 1–4; no new verification dependency.

**Interfaces:**
- Consumes: Completed responsive UI.
- Produces: Fresh evidence for each acceptance criterion before requesting approval.

- [x] **Step 1: Run typecheck.** Run `npm run typecheck`; expected: exit code 0.
- [x] **Step 2: Run the existing tests.** Run `npm test`; expected: all tests pass.
- [x] **Step 3: Run the production build.** Run `npm run build`; expected: exit code 0.
- [x] **Step 4: Run the Impeccable layout detector once** on the changed UI targets: `/Users/teste/.config/opencode/skills/impeccable/scripts/impeccable detect --json --scope layout <changed targets>`. Fix unexplained findings before finishing.
- [x] **Step 5: Complete the browser visual pass** at 320, 360, 375, 430, and 520px, plus 667×375 landscape; check light/dark theme and reduced motion. Verify page-level `scrollWidth <= clientWidth`, Agenda names, all alert filters, five nav labels, fixed-bar reachability, and modal safe areas.
- [x] **Step 6: Report implementation and evidence to Henrique. Do not commit or push. Stop for explicit approval before any Git publication.**

---

## Follow-up scope (approved 2026-12-08)

Henrique approved finishing the notification copy and publishing the work to Git.

### Task 6: Shared push/in-app notification copy

**Files:**
- Add: `src/lib/north-live/notification-copy.ts`
- Modify: `src/lib/server/push.ts`, `src/components/north-live/NorthLiveApp.tsx`, `src/app/api/push/test/route.ts`, `src/app/api/push/broadcast/route.ts`, `src/app/api/webhooks/zelle/route.ts`, `public/sw.js`, `src/lib/north-live/types.ts`, `src/lib/north-live/schedule-engine.ts`
- Add: `src/lib/north-live/__tests__/notification-copy.test.ts`

**Interfaces:**
- Consumes: `ParsedMessage` / `AlertItem` fields (`k`, `cu`, `w`, `b`, `d`, `rt`, `amt`, `day`, `st`, `sv`, `pr`, `prev`, `pst`, `next`).
- Produces: One PT-BR title, body, emoji and destination tab per notification kind, shared by server push and the in-app toast.

- [x] **Step 1: Centralize per-kind copy** with a short title carrying the emoji and customer, a scannable body, and the tab that resolves the notification.
- [x] **Step 2: Carry booking context into alerts** so day, time, service, cleaner, previous slot and postponed date reach the copy instead of being dropped.
- [x] **Step 3: Consume the shared copy** in server push, the realtime toast/foreground notification, the test push, admin broadcasts, the Zelle webhook and the service-worker fallback.
- [x] **Step 4: Verify copy** with per-kind tests, typecheck, the full suite and the production build; confirm the in-app toast stays inside 320–520px and short landscape with 44px dismiss targets.

### Task 7: Gmail integration restricted to the administrator

**Files:**
- Modify: `src/lib/server/auth.ts`, `src/app/api/config/users/route.ts`, `src/app/api/live/route.ts`, `src/app/api/sync/route.ts`, `src/components/north-live/AdminGoogleModal.tsx`
- Verify: `src/app/api/auth/google/*`, `src/app/api/config/users`, `src/lib/server/__tests__/api-routes.test.ts`

**Interfaces:**
- Consumes: Existing admin/team roles and the `ADMIN_EMAIL` session.
- Produces: Only the configured administrator can reach Gmail OAuth, sync, token export, disconnect or test-push source data.

- [x] **Step 1: Create managed accounts as team accounts** instead of admin accounts.
- [x] **Step 2: Normalize managed sessions to team** so a legacy stored admin role cannot grant Gmail access.
- [x] **Step 3: Gate Gmail work by role** in `/api/sync` and in the `/api/live?poll=1` auto-poll; hide the connected Gmail address and sync error from team sessions.
- [x] **Step 4: Verify** that a created user is stored as team, team gets 403 from sync/token/export, team sees no Gmail card or user panel in settings, and the administrator keeps the Gmail card and users panel.

### Task 8: Production Alertas crash and SSE timeout hotfix

**Files:**
- Modify: `src/components/north-live/AlertsAndPaymentsView.tsx`, `src/components/north-live/NorthLiveApp.tsx`, `src/lib/north-live/time.ts`, `src/app/api/events/route.ts`
- Add: `src/components/north-live/TabErrorBoundary.tsx`, `src/lib/north-live/__tests__/time.test.ts`

**Interfaces:**
- Consumes: Existing `AL` alerts, `O` bookings, `nowMs`, and the SSE realtime bridge.
- Produces: A bounded Alerts render, a tab-level fallback, hardened time formatting, and an SSE stream that ends before the serverless limit.

- [x] **Step 1: Reproduce at production scale.** The production state holds 1,909 messages (290 KB), 498 in the last 7 days. A 580-card fixture rendered 10,578 DOM nodes.
- [x] **Step 2: Bound the list.** Render 40 newest cards, then "Mostrar mais 40 · restam N" (44px); skip offscreen card paint with `content-visibility`.
- [x] **Step 3: Contain render failures.** Add a tab error boundary with retry that returns to Agenda.
- [x] **Step 4: Remove the 300s SSE timeout.** End the stream cleanly at 50s with `retry: 5000` so EventSource reconnects instead of the function timing out.
- [x] **Step 5: Harden time formatting** for missing or invalid timestamps.
- [x] **Step 6: Verify** at 320px with the 580-card fixture: initial render 21ms, 941 nodes, 40 cards, 44px load-more; after loading more, 80 cards, 1,653 nodes, no overflow. The malformed-item test showed the fallback while the shell stayed alive, and retry returned to Agenda. The SSE stream closed in 50s with 3 events.
