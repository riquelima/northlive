# North Live — Domain Glossary

- **Cleaning (`Limpeza`)**: A single scheduled cleaning appointment keyed uniquely by `bookingId|MM/DD/YYYY` in `America/New_York` time. Booking Koala reuses the same `bookingId` across recurring visits, so the composite key separates each date cleanly.
- **Provider / Cleaner (`Profissional`)**: Field cleaner named in Booking Koala emails (`On the Way`, `clocked in`, `clocked out`, `Professional(s)`).
- **Team (`Equipe`)**: User-defined mapping from cleaner display name to team label (e.g. `Equipe 5`), persisted across sessions because Booking Koala emails omit team numbers.
- **Unconfirmed Ghost (`Sem lembrete na véspera`)**: A scheduled cleaning whose `America/New_York` start time is less than 22.5 hours away (`Date.now() > startEpoch - 22.5h`) without a Booking Koala confirmation (`coming up soon` reminder, new booking, status ping, or reschedule within the 26h pre-window). Automatically moved to `Saíram da agenda deste dia` unless explicitly restored (`HID[key] === -1`).
- **Fixed Recurring (`Recorrente fixa`)**: Recurring client schedule template (seeded with Naturalbody SPA Mon/Tue 9pm & 10pm, Wed 9pm) rendered for future days until replaced seamlessly by the evening-before Booking Koala reminder email.
- **Payment Match (`Pagamento`)**: Either an automated Square/Venmo email receipt (exact name match `ok: true` or surname match `ok: false` flagged `confira`) or an operator-entered manual payment (`Zelle`, `Venmo`, `Square`, `Dinheiro`, `Cheque`, `Cartão`).
- **Admin Session**: Authenticated operator session (`northcleaningatl@gmail.com`) authorized to connect/disconnect Google OAuth Gmail access, trigger full Gmail re-syncs, manage Teams/Recurring rules, and mutate manual payments/hidden cleanings.
- **Team Viewer Session**: Optional read/ops session unlocked via Team PIN for office staff and field leads without exposing Google OAuth configuration.
