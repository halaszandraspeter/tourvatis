"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { ActionResult } from "@/components/form";
import { optText, parseForm, reqText } from "@/lib/form-data";
import { getMe, logChange, requireAuth } from "@/lib/session";
import { parseLocalDateTime } from "@/lib/time";
import { locToRow, type Loc } from "@/lib/gear";
import { locationNamer } from "@/lib/gear-server";
import { savePictureFromForm } from "@/lib/pictures";
import { bundleSizes } from "@/lib/labels";

const BundleForm = z.object({
  id: z.string().optional(),
  name: reqText("Név kötelező"),
  /** "practice_room" or "person:<uuid>" */
  home: z.string().regex(/^(practice_room|person:[0-9a-f-]{36})$/, "Válassz helyet"),
  items: z.string().catch(""),
  size: z.enum(bundleSizes).nullable().catch(null),
  notes: optText,
});

export async function saveBundle(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const parsed = parseForm(BundleForm, fd);
  if (!parsed.success) return { error: parsed.error };
  const { id, name, home, items, notes, size } = parsed.data;
  const current = id ? (await db.select({ pictureId: schema.bundle.pictureId }).from(schema.bundle).where(eq(schema.bundle.id, id)))[0]?.pictureId : null;
  let pictureId: string | null | undefined;
  try {
    pictureId = await savePictureFromForm(fd, current);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const values = {
    name,
    notes,
    size,
    ...(pictureId !== undefined ? { pictureId } : {}),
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
  if (b?.pictureId) await db.delete(schema.picture).where(eq(schema.picture.id, b.pictureId));
  if (b) await logChange("bundle", id, `Cucc törölve: ${b.name}`);
  revalidatePath("/cuccok");
  redirect("/cuccok");
}

const MoveForm = z.object({
  bundleId: z.string().uuid(),
  /** "practice_room" | "car:<uuid>" | "person:<uuid>" */
  to: z.string().regex(/^(practice_room|car:[0-9a-f-]{36}|person:[0-9a-f-]{36})$/, "Válaszd ki, hová került"),
  at: z.string().catch(""),
  note: optText,
});

/** Manual move: "the bass amp is now at Bence's place". */
export async function moveBundle(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const parsed = parseForm(MoveForm, fd);
  if (!parsed.success) return { error: parsed.error };
  const { bundleId, to, at, note } = parsed.data;
  const when = at ? parseLocalDateTime(at) : new Date();
  if (!when) return { error: "Érvénytelen időpont" };
  const loc: Loc =
    to === "practice_room" ? { type: "practice_room" }
    : to.startsWith("car:") ? { type: "car", carId: to.slice(4) }
    : { type: "person_home", personId: to.slice(7) };
  const [[b], me, nameLoc] = await Promise.all([
    db.select({ name: schema.bundle.name }).from(schema.bundle).where(eq(schema.bundle.id, bundleId)),
    getMe(),
    locationNamer(),
  ]);
  if (!b) return { error: "Nincs ilyen cucc" };
  await db.insert(schema.bundleMove).values({
    bundleId,
    at: when,
    ...locToRow(loc),
    source: "manual",
    note,
    byPersonId: me?.id ?? null,
  });
  await logChange("bundle", bundleId, `Áthelyezve: ${b.name} → ${nameLoc(loc)}`);
  revalidatePath(`/cuccok/${bundleId}`);
  revalidatePath("/cuccok");
  return { ok: true };
}
