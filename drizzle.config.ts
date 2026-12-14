import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// Same precedence as Next.js in development (first file wins; dotenv never overrides).
for (const path of [".env.development.local", ".env.local", ".env.development", ".env"]) {
  config({ path, quiet: true });
}

// Migrations prefer Neon's direct (unpooled) connection when available.
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
console.log(url ? `drizzle: using DATABASE_URL (${new URL(url).host})` : "drizzle: using local PGlite (./.pglite)");

export default url
  ? defineConfig({
      dialect: "postgresql",
      schema: "./src/db/schema.ts",
      out: "./drizzle",
      dbCredentials: { url },
    })
  : defineConfig({
      dialect: "postgresql",
      driver: "pglite",
      schema: "./src/db/schema.ts",
      out: "./drizzle",
      dbCredentials: { url: process.env.PGLITE_DIR ?? "./.pglite" },
    });
