import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";

/** The single settings row, created on first access. */
export async function getSettings() {
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
  if (row) return row;
  const [created] = await db.insert(schema.settings).values({ id: 1 }).onConflictDoNothing().returning();
  return created ?? (await db.select().from(schema.settings).where(eq(schema.settings.id, 1)))[0];
}
