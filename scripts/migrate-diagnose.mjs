// drizzle-kit's spinner swallows the database error when a migration fails. This reruns the
// pending migrations through drizzle-orm's migrator (one transaction, rolled back on error)
// only to print the real Postgres message.
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { migrate } from "drizzle-orm/neon-serverless/migrator";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
const pool = new Pool({ connectionString: url });
try {
  await migrate(drizzle(pool), { migrationsFolder: "drizzle" });
  console.error("migrate-diagnose: migrations applied on retry.");
} catch (e) {
  const pg = e?.cause ?? e;
  console.error("\nMIGRATION FAILED:", pg?.message || String(pg));
  for (const k of ["code", "detail", "constraint", "table", "column", "where"]) if (pg?.[k]) console.error(`  ${k}: ${pg[k]}`);
  if (e?.query) console.error("  statement:", String(e.query).slice(0, 500));
  process.exitCode = 1;
} finally {
  await pool.end();
}
