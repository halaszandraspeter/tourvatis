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

## Infrastructure setup (one-time)

1. **GitHub**: create an empty repo and push this one (`git remote add origin … && git push -u origin main`).
2. **Vercel**: *Add New → Project*, import the repo. The framework is detected automatically.
3. **Neon**: in the Vercel project go to *Storage → Create Database → Neon*, connect it to all environments.
   This injects `DATABASE_URL`. Then run the migration against it once, locally:
   `vercel env pull .env.local` → `npm run db:migrate`.
   (Afterwards `.env.local` points at Neon. Remove `DATABASE_URL` from it to go back to PGlite.)
4. **Env vars** in Vercel (*Settings → Environment Variables*): `SITE_PASSWORD`, `AUTH_SECRET`
   (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
5. **Google Maps Platform** (needed for address search now and drive times later):
   - console.cloud.google.com → new project → enable billing (the monthly free credit covers a band's usage).
   - *APIs & Services → Library*: enable **Places API (New)** and **Routes API**.
   - *Credentials → Create API key* → restrict it to those two APIs (no referrer restriction: it's only used server-side).
   - Set `GOOGLE_MAPS_API_KEY` in Vercel and in `.env.local`.
   - Optional: set a budget alert under *Billing → Budgets*.
