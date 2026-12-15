// Vercel runs `vercel-build` instead of `build` when present.
// Production deployments apply pending Drizzle migrations before building, so contributors
// never need production database credentials: committing a migration file is enough.
// Preview deployments skip it, so unmerged schema changes never touch the shared database.
import { execSync } from "node:child_process";

const run = (cmd) => execSync(cmd, { stdio: "inherit" });

if (process.env.VERCEL_ENV === "production") {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set for Production — connect the Neon database in Vercel.");
    process.exit(1);
  }
  try {
    run("npx drizzle-kit migrate");
  } catch {
    // Print the real database error, then fail the build.
    try { execSync("node scripts/migrate-diagnose.mjs", { stdio: "inherit" }); } catch {}
    process.exit(1);
  }
} else {
  console.log(`Skipping migrations (VERCEL_ENV=${process.env.VERCEL_ENV ?? "unset"}).`);
}

run("npx next build");
