# North Live — iPhone Web App & Live Gmail Sync Architecture

## Problem Statement
Anna (North Cleaning ATL) built a Claude Artifact prototype (`North Live`) to track daily Booking Koala cleanings, cleaner statuses (`On the way`, `Clock in`, `Clock out`, `Atrasada`), future 7-day schedule changes, Square/Venmo/Zelle payments, alerts, and reviews from `contact@northcleaningatl.com`. However, the prototype has no server: it requires someone at the office to keep a Mac awake with Claude open, exposes no native mobile iPhone PWA experience, and uses generic Booking Koala colors rather than North Cleaning ATL's official brand identity.

## Solution
Build **North Live** as a mobile-first iPhone Web App (Next.js App Router + TypeScript + Tailwind CSS v4 + PWA manifest) styled identically to North Cleaning ATL's official brand (`#0A2E3C` Deep Navy, `#0EC0E0` Cyan Sparkle icon & wordmark, `#0A7A92` Action Teal, `Poppins` typography) while preserving every operational workflow, layout simplicity, status color badge, and email-parsing rule from Anna's prototype.

## Architecture & Gmail Integration
- **Admin Login (`northcleaningatl@gmail.com` / `north123`)**: Authenticated via signed HTTP-only session cookie (`HMAC-SHA256`), unlocking full operational controls and the **Conectar com Google (Gmail)** flow.
- **Team Viewer Access (PIN-gated optional mode)**: Allows field leads / office staff to view live data synced to the server without needing Google credentials or leaving a Mac running.
- **Google OAuth 2.0 + Non-Expiring Refresh Token**:
  - Uses the client's registered `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` with `access_type=offline&prompt=consent` (`gmail.readonly` + `userinfo.email`).
  - Also supports `GOOGLE_REFRESH_TOKEN` via environment variable or direct Admin input.
  - Immediately upon connecting Gmail, runs a full historical + 7-day sync (`syncGmail({ full: true })`) so all cleanings, alerts, payments, and reviews appear right away ("Quando logar e conectar o gmail os dados sobem").
  - Automatic background incremental polling + manual `Atualizar` trigger + optional `/api/cron/sync` endpoint keeps all iPhone sessions live 24/7.
- **Persistence Adapter**: Uses Supabase (`nl_state`, `nl_oauth_tokens` with RLS enabled) when `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY` are configured, with zero-config JSON file persistence (`.data/north-live.json`) locally.

## Testing Seams
1. **Email Parser (`parseMessage`)**: Verifies Booking Koala status/booking/modification/postpone/cancellation/review parsing plus forwarded Square/Venmo payment parsing.
2. **Schedule & Payment Engine (`buildSchedule`, `computeCleaningStatus`, `matchPayment`, `isBookingConfirmedOrVisible`)**: Verifies `bookingId|date` separation, reschedules, unconfirmed 22.5h/26h ghost pruning, Naturalbody SPA fixed recurring placeholder replacement, live status timers, and Venmo/Square/Zelle payment matching.
3. **Auth & Sync API Routes**: Verifies Admin login cookie protection, unauthorized rejection, Google OAuth state handling, and state mutation endpoints (`/api/ops/pay`, `/api/ops/hide`, `/api/config/teams`, `/api/config/recurring`).
