import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema";

export type DB = NeonHttpDatabase<typeof schema>;

/**
 * Neon (serverless HTTP) when DATABASE_URL is set — production / Vercel.
 * Otherwise an embedded PGlite database in ./.pglite for local development,
 * so the app runs before any cloud infrastructure exists.
 * Both expose the same Drizzle query API; we type against the Neon one.
 */
function createDb(): DB {
  const url = process.env.DATABASE_URL;
  if (url) return drizzleNeon(neon(url), { schema });

  // Lazy require keeps PGlite (wasm) out of production bundles.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PGlite } = require("@electric-sql/pglite");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { drizzle } = require("drizzle-orm/pglite");
  const g = globalThis as unknown as { __pglite?: unknown };
  g.__pglite ??= new PGlite(process.env.PGLITE_DIR ?? "./.pglite");
  return drizzle(g.__pglite, { schema }) as DB;
}

const g = globalThis as unknown as { __db?: DB };
export const db: DB = (g.__db ??= createDb());
export { schema };
