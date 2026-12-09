# Counter

End-of-shift close app for convenience/gas stores. Next.js (App Router) + Supabase + Tailwind, PWA.
Plan: schema, RLS and build order live in the project thread (`plan-v1.md`).

## Run locally

```bash
cp .env.example .env.local   # fill in the publishable key
npm install
npm run dev                  # http://localhost:3000
npm test                     # unit tests (Vitest)
npm run typecheck
BASE_URL=https://counter-tpn9.vercel.app npm run e2e   # Playwright happy path (iPhone)
```

The Playwright test logs in as the shift lead, clocks in at Derry, enters the Dec 7 numbers and
checks the result says "Lottery short $30.00". It stops before submitting unless `E2E_SUBMIT=1`
(submitting moves the demo store forward, so the next run starts from new ticket numbers).

## Environment (Vercel)

- `SUPABASE_SECRET_KEY` (server only): needed for invites, PIN resets and deactivations.
- Supabase URL and publishable key have defaults in `lib/supabase/env.ts`.
- In Supabase Auth settings, turn off "Allow new users to sign up". Accounts come from invites.

## Database

Migrations are in `supabase/migrations/`, applied in order to the `counter` Supabase project.
Demo data, run once in order: `bootstrap_demo.sql`, `bootstrap_demo_step2.sql`, `bootstrap_demo_step3.sql`,
then `seed_dec7_demo.sql` (Derry set up like the Dec 7 paper sheet, 10 earlier closes so bin 25 is
flagged unusual, starter opening/closing checklists).

| Login | PIN | Role |
|---|---|---|
| owner@counter.demo | 400400 | Owner |
| cashier@counter.demo | 100100 | Cashier |
| (603) 555-0101 | 101101 | Cashier (phone login, Dunbarton) |
| manager@counter.demo | 300300 | Manager (Derry) |
| lead@counter.demo | 200200 | Shift lead (Derry) |

## Auth

Email or US phone number + 6-digit PIN. Phone logins map to `+1XXXXXXXXXX@phone.counter.app`
internally, so no SMS provider is needed. Accounts are created by invite (Step 2), never self sign-up.
Every RLS policy checks `profiles.active`, so a deactivated employee loses data access on their next request.
