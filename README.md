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
```

## Database

Migrations are in `supabase/migrations/`, applied in order to the `counter` Supabase project.
`supabase/bootstrap_demo.sql` creates a demo org and test logins (demo only).

| Login | PIN | Role |
|---|---|---|
| owner@counter.demo | 400400 | Owner |
| cashier@counter.demo | 100100 | Cashier |
| (603) 555-0101 | 101101 | Cashier (phone login) |

## Auth

Email or US phone number + 6-digit PIN. Phone logins map to `+1XXXXXXXXXX@phone.counter.app`
internally, so no SMS provider is needed. Accounts are created by invite (Step 2), never self sign-up.
Every RLS policy checks `profiles.active`, so a deactivated employee loses data access on their next request.
