# Tourvatis

Zenekari turnébeosztás: gyülekező, autók és rendszámok, ki hol ül, melyik cucc melyik autóba, menetrend a helyszínen.
Lásd: [PLAN.md](PLAN.md).

Next.js 16 · Tailwind 4 · shadcn/ui · Drizzle · Neon Postgres · Vercel.

## Local development

```bash
npm install
cp .env.example .env.local   # set SITE_PASSWORD and AUTH_SECRET
npm run db:migrate           # with DATABASE_URL empty this creates ./.pglite (embedded Postgres)
npm run dev
```

With `DATABASE_URL` empty, the app uses an embedded PGlite database in `./.pglite`, so no cloud setup is needed to develop.
Delete the folder and migrate again to start fresh.

Schema changes: edit `src/db/schema.ts` → `npm run db:generate` → `npm run db:migrate`.

## Workflow

- **Contributors** only need GitHub access. Develop against the local PGlite database (no production credentials),
  commit, push to `main`.
- **Schema changes**: edit `src/db/schema.ts` → `npm run db:generate` → commit the new file in `drizzle/`.
  The next **production** deployment applies it (`scripts/vercel-build.mjs` runs `drizzle-kit migrate` before `next build`).
  Preview deployments never migrate.
- Every push to `main` deploys to production. Use a branch + pull request for a preview deployment first.

## Infrastructure (owned by the repo owner's Vercel account)

1. Vercel: *Add New → Project → Import Git Repository* → `tourvatis` (import, don't clone).
2. Env vars for Production + Preview: `SITE_PASSWORD`, `AUTH_SECRET`
   (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
3. *Storage → Create Database → Neon*, connection name `DATABASE` (→ `DATABASE_URL`), no database branches.
   The tables are created by the first production deployment after connecting.
4. **Google Maps Platform** (address search now, drive times later):
   - console.cloud.google.com → new project → enable billing (the monthly free credit covers a band's usage).
   - *APIs & Services → Library*: enable **Places API (New)** and **Routes API**.
   - *Credentials → Create API key* → restrict it to those two APIs (no referrer restriction: it's only used server-side).
   - Set `GOOGLE_MAPS_API_KEY` in Vercel. Locally, put a key in `.env.local` only if you need address search while developing.
   - Optional: set a budget alert under *Billing → Budgets*.
