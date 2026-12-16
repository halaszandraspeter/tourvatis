// Applies pending Drizzle migrations to the production database (Neon) and prints the real
// Postgres error if one fails. Used by vercel-build; local development uses `npm run db:migrate`.
import { neonConfig, Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";

if (globalThis.WebSocket) neonConfig.webSocketConstructor = globalThis.WebSocket;
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.error("migrate: DATABASE_URL is not set");
  process.exit(1);
}
console.log(`migrate: applying pending migrations to ${new URL(url).host}…`);
const pool = new Pool({ connectionString: url });
const timer = setTimeout(() => {
  console.error("migrate: no answer from the database after 120 s");
  process.exit(1);
}, 120_000);
try {
  // One transaction: a failing migration leaves nothing half-applied.
  await migrate(drizzle(pool), { migrationsFolder: "drizzle" });
  console.log("migrate: done");
} catch (e) {
  const pg = e?.cause ?? e;
  console.error("\nMIGRATION FAILED:", pg?.message || String(pg));
  for (const k of ["code", "detail", "hint", "constraint", "table", "column", "where"]) if (pg?.[k]) console.error(`  ${k}: ${pg[k]}`);
  if (e?.query) console.error("  statement:", String(e.query).slice(0, 800));
  process.exitCode = 1;
} finally {
  clearTimeout(timer);
  await pool.end().catch(() => {});
}
