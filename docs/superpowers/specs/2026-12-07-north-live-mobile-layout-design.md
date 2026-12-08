# North Live — Mobile Layout Refinement

## Intent

Make North Live easier to scan and operate on narrow phones without changing
what it does. The main use is quick, thumb-first supervision of today's jobs,
payments, alerts, and team activity on an iPhone PWA.

## Current UI

The app already uses a centered mobile shell (maximum width 520px), a fixed
brand/date header, a vertically scrolling content region, and a fixed
five-destination bottom bar for admin accounts. The visual identity is Deep
Navy, Cyan, Action Teal, and Poppins.

The current 520px view is usable, but a rendered 316px-wide probe confirmed
that the header title wraps, its live-status label is reduced to 28px, and
customer/cleaner names in Agenda cards can be squeezed to 7px. The page itself
does not overflow; the day rail is an intentional horizontal scroller. Agenda
and Alertas also rely on horizontal control rails, Alertas can show many
filters and hundreds of cards, and compact three-column metrics can compete
for width.

A source review also found that the fixed header includes the date rail and is
173px tall in portrait; in a short 667×375 landscape viewport, the 59px bottom
bar leaves little room for the active screen, especially with a toast or
connection banner. The app-fetch failure path can leave the content area blank;
network/retry behavior is outside this layout pass.

## Goals

- Improve reading order, spacing rhythm, and touch comfort across 320–520px.
- Keep all destinations and operational data available on phones.
- Prevent page-level horizontal overflow, clipped controls, and accidental
  text collisions at narrow widths and landscape heights.
- Keep existing light/dark themes, status colors, brand assets, and Poppins.
- Preserve the centered phone-shell presentation on tablets and desktop.
- Respect safe areas and keep content reachable above the fixed navigation.

## Non-goals

- No changes to Gmail, Booking Koala, payments, alerts, push, auth, or business
  rules.
- No new network retry/error behavior; the existing cold-load failure state is
  a separate follow-up.
- No rebrand, new dashboard information architecture, or new dependency.
- No removal of current navigation destinations or operational controls.
- No broad copy rewrite. Dynamic names and payment details must remain
  accessible; avoid forcing them into one line just to prevent wrapping.
- One existing Finance integration sentence may be corrected if it still says
  payment pushes go only to the admin; all subscribed app devices now receive
  them. No notification behavior changes belong in this pass.

## Approaches

1. **Mobile-first refinement (selected by Henrique):** preserve the existing
   app shell and brand, then reflow dense controls and content where the
   available width demands it. Keep the larger-screen shell centered at 520px.
   This addresses the requested phone experience with the least operational
   risk.
2. **Adaptive tablet/desktop dashboard:** retain the phone experience but
   introduce multi-column layouts and alternate navigation at larger widths.
   This would improve desktop use but substantially broaden the scope and is
   not requested.

## Design calls for implementation

- Keep the shell, bottom-tab destinations, and existing colors; use the current
  design system as authority rather than introducing a new visual language.
- Use a 4/8px spacing rhythm and fluid horizontal gutters. Let content drive
  breakpoints; target 320, 360, 375, 430, and 520px.
- At narrow widths, reduce header-action labels before shrinking hit areas;
  icon-only controls retain accessible names. Keep the brand title intact and
  the live state understandable. Keep the day selector available as a
  horizontal rail with a clear overflow cue.
- At narrow widths, appointment cards must reflow instead of shrinking the
  customer/cleaner area to a sliver. Keep time and status prominent, and allow
  full client and cleaner names to remain readable.
- In short landscape, compact the fixed header/date region enough to preserve
  useful space for the active screen while keeping day selection reachable.
- Reflow three-column KPI summaries when the card's actual available width is
  too small; do not rely on viewport width alone when the same component is
  nested.
- Respect left/right safe-area insets in landscape as well as top/bottom insets.
- Keep primary bottom navigation at five items. Labels must remain legible and
  single-line; maintain touch targets of at least 44px.
- For dense filters, preserve all filter choices while choosing a narrow-width
  presentation that does not make users guess that hidden options exist.
- Reflow KPI groups when three columns become cramped. Give names, addresses,
  amounts, and other dynamic values `min-width: 0` and a deliberate wrap or
  disclosure strategy; do not globally apply `nowrap` or `break-all`.
- Preserve visual and keyboard/screen-reader order. Keep the existing main
  scroll region and ensure its final content clears the fixed bottom bar.

## Acceptance criteria

- No page-level horizontal overflow at 320, 360, 375, 430, or 520px. Any
  intentional horizontal rail has an apparent continuation and usable targets.
- Header, bottom nav, filters, cards, and modal settings remain operable at
  320px and in a short landscape viewport (667×375).
- Customer and cleaner names are not truncated in Agenda cards at 320px.
  Other unusually long values/details may wrap or use a deliberate, accessible
  disclosure without overlapping controls.
- Five navigation labels do not wrap or collide; touch targets remain at least
  44×44px.
- Light and dark themes retain readable contrast; reduced motion remains
  supported.
- Verify rendered screenshots at narrow phone, standard phone, 520px shell, and
  short landscape sizes, plus typecheck and the existing test suite.

## Scope

Shared app shell and navigation; `AgendaView`, `WeekOverviewView`,
`AlertsAndPaymentsView`, `FinancialHubView`, `QualityHubView`, and the
admin/team settings and teams modals. The login screen is excluded unless the
shared responsive audit finds an issue directly caused by the same layout
tokens.
