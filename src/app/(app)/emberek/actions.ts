"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, gte } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { ActionResult } from "@/components/form";
import { addressShape, checkbox, optText, parseForm, reqText } from "@/lib/form-data";
import { roles, travelModes } from "@/lib/labels";
import { logChange, requireAuth } from "@/lib/session";
import { upcomingCutoff } from "@/lib/events";
import { recomputeEvent } from "@/lib/recompute";

const PersonForm = z.object({
  id: z.string().optional(),
  name: reqText("Név kötelező"),
  role: z.enum(roles),
  phone: optText,
  travelMode: z.enum(travelModes),
  active: checkbox,
  ...addressShape,
});

export async function savePerson(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const parsed = parseForm(PersonForm, fd);
  if (!parsed.success) return { error: parsed.error };
  const { id, address, lat, lng, ...rest } = parsed.data;
  const values = { ...rest, address, lat, lng };

  if (id) {
    await db.update(schema.person).set(values).where(eq(schema.person.id, id));
    await logChange("person", id, `Személy módosítva: ${values.name}`);
  } else {
    const [p] = await db.insert(schema.person).values(values).returning({ id: schema.person.id });
    await logChange("person", p.id, `Új személy: ${values.name}`);
    // A new band member comes to the upcoming gigs too (as events add all members when created).
    if (values.role === "member" && values.active) {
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
  if (p) await logChange("person", id, `Személy törölve: ${p.name}`);
  revalidatePath("/emberek");
  redirect("/emberek");
}
