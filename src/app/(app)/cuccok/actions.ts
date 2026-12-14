"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { ActionResult } from "@/components/form";
import { optText, parseForm, reqText } from "@/lib/form-data";
import { logChange, requireAuth } from "@/lib/session";

const BundleForm = z.object({
  id: z.string().optional(),
  name: reqText("Név kötelező"),
  /** "practice_room" or "person:<uuid>" */
  home: z.string().regex(/^(practice_room|person:[0-9a-f-]{36})$/, "Válassz helyet"),
  items: z.string().catch(""),
  notes: optText,
});

export async function saveBundle(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const parsed = parseForm(BundleForm, fd);
  if (!parsed.success) return { error: parsed.error };
  const { id, name, home, items, notes } = parsed.data;
  const values = {
    name,
    notes,
    home: home === "practice_room" ? ("practice_room" as const) : ("person_home" as const),
    homePersonId: home.startsWith("person:") ? home.slice("person:".length) : null,
  };
  const itemNames = items
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  // neon-http has no interactive transactions; these writes are idempotent enough for a band app.
  let bundleId = id;
  if (bundleId) {
    await db.update(schema.bundle).set(values).where(eq(schema.bundle.id, bundleId));
    await db.delete(schema.bundleItem).where(eq(schema.bundleItem.bundleId, bundleId));
    await logChange("bundle", bundleId, `Cucc módosítva: ${name}`);
  } else {
    const [b] = await db.insert(schema.bundle).values(values).returning({ id: schema.bundle.id });
    bundleId = b.id;
    await logChange("bundle", bundleId, `Új cucc: ${name}`);
  }
  if (itemNames.length) {
    await db
      .insert(schema.bundleItem)
      .values(itemNames.map((n, i) => ({ bundleId: bundleId!, name: n, sort: i })));
  }
  revalidatePath("/cuccok");
  redirect("/cuccok");
}

export async function deleteBundle(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const id = String(fd.get("id"));
  const [b] = await db.delete(schema.bundle).where(eq(schema.bundle.id, id)).returning();
  if (b) await logChange("bundle", id, `Cucc törölve: ${b.name}`);
  revalidatePath("/cuccok");
  redirect("/cuccok");
}
