"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, max } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { ActionResult } from "@/components/form";
import { isUuid, optText, parseForm, reqText } from "@/lib/form-data";
import { getMe, logChange, requireAuth } from "@/lib/session";
import { parseLocalDateTime } from "@/lib/time";
import { locToRow, type Loc } from "@/lib/gear";
import { locationNamer } from "@/lib/gear-server";
import { savePictureFromForm } from "@/lib/pictures";
import { bundleSizes } from "@/lib/labels";
import { gearKind } from "@/db/schema";

const BundleForm = z.object({
  id: z.string().optional(),
  name: reqText("Név kötelező"),
  /** "practice_room" or "person:<uuid>" */
  home: z.string().regex(/^(practice_room|person:[0-9a-f-]{36})$/, "Válassz helyet"),
  kind: z.enum(gearKind.enumValues).catch("item"),
  /** whose it is: a person's id, or "kozos" (the band's). Always chosen; empty is not accepted. */
  ownerId: z
    .string({ error: "Válaszd ki, kié a cucc" })
    .refine((v) => v === "kozos" || z.uuid().safeParse(v).success, "Válaszd ki, kié a cucc")
    .transform((v) => (v === "kozos" ? null : v)),
  size: z.enum(bundleSizes).nullable().catch(null),
  notes: optText,
});

export async function saveBundle(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const parsed = parseForm(BundleForm, fd);
  if (!parsed.success) return { error: parsed.error };
  const { id, name, home, kind, notes, size, ownerId } = parsed.data;
  const current = id ? (await db.select({ pictureId: schema.bundle.pictureId }).from(schema.bundle).where(eq(schema.bundle.id, id)))[0]?.pictureId : null;
  let pictureId: string | null | undefined;
  try {
    pictureId = await savePictureFromForm(fd, current);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const values = {
    name,
    kind,
    notes,
    size,
    ownerId,
    ...(pictureId !== undefined ? { pictureId } : {}),
    home: home === "practice_room" ? ("practice_room" as const) : ("person_home" as const),
    homePersonId: home.startsWith("person:") ? home.slice("person:".length) : null,
  };
  const what = kind === "container" ? "Csomag" : "Tárgy";
  let bundleId = id;
  if (bundleId) {
    await db.update(schema.bundle).set(values).where(eq(schema.bundle.id, bundleId));
    // A container turned into an item can't hold anything any more.
    if (kind === "item") await db.delete(schema.bundleContent).where(eq(schema.bundleContent.containerId, bundleId));
    await logChange("bundle", bundleId, `${what} módosítva: ${name}`);
  } else {
    const [b] = await db.insert(schema.bundle).values(values).returning({ id: schema.bundle.id });
    bundleId = b.id;
    await logChange("bundle", bundleId, `Új ${what.toLowerCase()}: ${name}`);
  }
  revalidatePath("/cuccok");
  // Edits happen in a popup on the cucc's own page: stay there.
  if (id) {
    revalidatePath(`/cuccok/${id}`);
    return { ok: true };
  }
  // A new container opens straight away so its contents can be filled in.
  redirect(kind === "container" ? `/cuccok/${bundleId}#tartalom` : "/cuccok");
}

export async function deleteBundle(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const id = String(fd.get("id"));
  const [b] = await db.delete(schema.bundle).where(eq(schema.bundle.id, id)).returning();
  if (b?.pictureId) await db.delete(schema.picture).where(eq(schema.picture.id, b.pictureId));
  if (b) await logChange("bundle", id, `Cucc törölve: ${b.name}`);
  revalidatePath("/cuccok");
  // The page moves on by itself (replacing the deleted cucc's page in the history).
  return { ok: true };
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

async function containerOf(id: string) {
  if (!isUuid(id)) return null;
  const [c] = await db.select().from(schema.bundle).where(eq(schema.bundle.id, id));
  return c?.kind === "container" ? c : null;
}

function revalidateGear(...ids: string[]) {
  revalidatePath("/cuccok");
  for (const id of ids) revalidatePath(`/cuccok/${id}`);
}

/** Put existing items into a container. */
export async function addToContainer(containerId: string, itemIds: string[]) {
  await requireAuth();
  const c = await containerOf(containerId);
  const ids = [...new Set(itemIds.filter(isUuid))].filter((i) => i !== containerId);
  if (!c || !ids.length) return;
  const items = await db
    .select({ id: schema.bundle.id, name: schema.bundle.name })
    .from(schema.bundle)
    .where(and(inArray(schema.bundle.id, ids), eq(schema.bundle.kind, "item")));
  if (!items.length) return;
  const [{ last }] = await db.select({ last: max(schema.bundleContent.sort) }).from(schema.bundleContent).where(eq(schema.bundleContent.containerId, containerId));
  await db
    .insert(schema.bundleContent)
    .values(items.map((it, i) => ({ containerId, itemId: it.id, sort: (last ?? -1) + 1 + i })))
    .onConflictDoNothing();
  await logChange("bundle", containerId, `${c.name}: bele ${items.map((i) => i.name).join(", ")}`);
  revalidateGear(containerId, ...items.map((i) => i.id));
}

/** Create a new item right inside a container (it lives where the container lives). */
export async function createItemInContainer(containerId: string, name: string) {
  await requireAuth();
  const c = await containerOf(containerId);
  const clean = name.trim();
  if (!c || !clean) return;
  const [it] = await db
    .insert(schema.bundle)
    .values({ name: clean, kind: "item", home: c.home, homePersonId: c.homePersonId })
    .returning({ id: schema.bundle.id });
  const [{ last }] = await db.select({ last: max(schema.bundleContent.sort) }).from(schema.bundleContent).where(eq(schema.bundleContent.containerId, containerId));
  await db.insert(schema.bundleContent).values({ containerId, itemId: it.id, sort: (last ?? -1) + 1 });
  await logChange("bundle", it.id, `Új tárgy: ${clean} (${c.name})`);
  revalidateGear(containerId);
}

/** Take an item out of a container (the item itself stays). */
export async function removeFromContainer(containerId: string, itemId: string) {
  await requireAuth();
  if (!isUuid(containerId) || !isUuid(itemId)) return;
  const [[c], [it]] = await Promise.all([
    db.select({ name: schema.bundle.name }).from(schema.bundle).where(eq(schema.bundle.id, containerId)),
    db.select({ name: schema.bundle.name }).from(schema.bundle).where(eq(schema.bundle.id, itemId)),
  ]);
  await db
    .delete(schema.bundleContent)
    .where(and(eq(schema.bundleContent.containerId, containerId), eq(schema.bundleContent.itemId, itemId)));
  if (c && it) await logChange("bundle", containerId, `${c.name}: kivéve ${it.name}`);
  revalidateGear(containerId, itemId);
}

/** Put one item into several containers (from the item's page). */
export async function addItemToContainers(itemId: string, containerIds: string[]) {
  await requireAuth();
  for (const c of [...new Set(containerIds)]) await addToContainer(c, [itemId]);
}
