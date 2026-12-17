"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ACCENTS } from "@/lib/colors";
import { and, eq, gte, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { ActionResult } from "@/components/form";
import { addressShape, checkbox, optText, parseForm, reqText } from "@/lib/form-data";
import { roles, travelModes } from "@/lib/labels";
import { logChange, requireAuth } from "@/lib/session";
import { upcomingCutoff } from "@/lib/events";
import { recomputeEvent } from "@/lib/recompute";
import { savePictureFromForm } from "@/lib/pictures";

const PersonForm = z.object({
  id: z.string().optional(),
  name: reqText("Név kötelező"),
  role: z.enum(roles),
  phone: optText,
  // No longer asked on the form: how someone travels is chosen per event.
  travelMode: z.enum(travelModes).optional(),
  comesByDefault: checkbox,
  color: z.string().transform((v) => (v in ACCENTS ? v : null)).catch(null),
  ...addressShape,
})
  // Band members are picked up at home and called when plans change.
  .refine((v) => v.role !== "member" || !!v.phone, { message: "Tagnál a telefon kötelező", path: ["phone"] })
  .refine((v) => v.role !== "member" || !!v.address, { message: "Tagnál a lakcím kötelező", path: ["address"] });

/**
 * An address typed by hand (not picked from the suggestions) has no coordinates. If someone
 * else already has exactly the same address with coordinates (e.g. a partner living with a band
 * member), reuse them, so pickups and drive times work without re-picking it.
 */
async function coordsFromSameAddress(address: string) {
  const [match] = await db
    .select({ lat: schema.person.lat, lng: schema.person.lng })
    .from(schema.person)
    .where(and(sql`lower(trim(${schema.person.address})) = lower(trim(${address}))`, isNotNull(schema.person.lat), isNotNull(schema.person.lng)))
    .limit(1);
  return match ?? null;
}

export async function savePerson(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const parsed = parseForm(PersonForm, fd);
  if (!parsed.success) return { error: parsed.error };
  const { id, address, ...data } = parsed.data;
  // Members always come by default; for crew it's the box on the form.
  const rest = { ...data, comesByDefault: data.role === "member" || data.comesByDefault };
  let { lat, lng } = parsed.data;
  if (address && (lat == null || lng == null)) {
    const same = await coordsFromSameAddress(address);
    if (same) ({ lat, lng } = same);
  }
  const current = id
    ? (await db.select({ pictureId: schema.person.pictureId }).from(schema.person).where(eq(schema.person.id, id)))[0]?.pictureId
    : null;
  let pictureId: string | null | undefined;
  try {
    pictureId = await savePictureFromForm(fd, current);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const values = { ...rest, address, lat, lng, ...(pictureId !== undefined ? { pictureId } : {}) };

  if (id) {
    await db.update(schema.person).set(values).where(eq(schema.person.id, id));
    await logChange("person", id, `Személy módosítva: ${values.name}`);
  } else {
    const [p] = await db.insert(schema.person).values(values).returning({ id: schema.person.id });
    await logChange("person", p.id, `Új személy: ${values.name}`);
    // Someone who comes by default comes to the upcoming gigs too (as events add them when created).
    if (values.comesByDefault) {
      const upcoming = await db.select({ id: schema.event.id }).from(schema.event).where(gte(schema.event.showStart, upcomingCutoff()));
      if (upcoming.length) {
        await db
          .insert(schema.eventPerson)
          .values(upcoming.map((e) => ({ eventId: e.id, personId: p.id })))
          .onConflictDoNothing();
        await Promise.all(upcoming.map((e) => recomputeEvent(e.id)));
      }
    }
  }
  revalidatePath("/emberek");
  redirect("/emberek");
}

export async function deletePerson(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const id = String(fd.get("id"));
  const cars = await db.select({ id: schema.car.id }).from(schema.car).where(eq(schema.car.ownerId, id));
  if (cars.length) return { error: "Van autója – előbb töröld vagy add át az autót, vagy állítsd inaktívra." };
  const [p] = await db.delete(schema.person).where(eq(schema.person.id, id)).returning();
  if (p?.pictureId) await db.delete(schema.picture).where(eq(schema.picture.id, p.pictureId));
  if (p) await logChange("person", id, `Személy törölve: ${p.name}`);
  revalidatePath("/emberek");
  // DeleteButton moves on to the list (replacing this page in the history).
  return { ok: true };
}
