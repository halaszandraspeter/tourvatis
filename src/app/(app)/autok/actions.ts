"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { ActionResult } from "@/components/form";
import { optText, parseForm, reqText } from "@/lib/form-data";
import { logChange, requireAuth } from "@/lib/session";
import { savePictureFromForm } from "@/lib/pictures";

const CarForm = z.object({
  id: z.string().optional(),
  ownerId: z.uuid("Válassz tulajdonost"),
  plate: reqText("Rendszám kötelező").transform((v) => v.toUpperCase().replace(/\s+/g, "")),
  model: optText,
  seats: z.coerce.number().int().min(2, "Legalább 2 ülés").max(9, "Max. 9 ülés"),
  // Halves allowed (2.5); a comma works too.
  trunkSlots: z.preprocess(
    (v) => (typeof v === "string" ? v.replace(",", ".") : v),
    z.coerce.number().min(1.5, "Legalább 1,5").max(6, "Max. 6").multipleOf(0.5, "Fél ülésenként adható meg (pl. 2,5)"),
  ),
  notes: optText,
});

export async function saveCar(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const parsed = parseForm(CarForm, fd);
  if (!parsed.success) return { error: parsed.error };
  const { id, ...fields } = parsed.data;
  const current = id ? (await db.select({ pictureId: schema.car.pictureId }).from(schema.car).where(eq(schema.car.id, id)))[0]?.pictureId : null;
  let pictureId: string | null | undefined;
  try {
    pictureId = await savePictureFromForm(fd, current);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const values = { ...fields, ...(pictureId !== undefined ? { pictureId } : {}) };
  if (id) {
    await db.update(schema.car).set(values).where(eq(schema.car.id, id));
    await logChange("car", id, `Autó módosítva: ${values.plate}`);
  } else {
    const [c] = await db.insert(schema.car).values(values).returning({ id: schema.car.id });
    await logChange("car", c.id, `Új autó: ${values.plate}`);
  }
  revalidatePath("/autok");
  redirect("/autok");
}

export async function deleteCar(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const id = String(fd.get("id"));
  const [c] = await db.delete(schema.car).where(eq(schema.car.id, id)).returning();
  if (c?.pictureId) await db.delete(schema.picture).where(eq(schema.picture.id, c.pictureId));
  if (c) await logChange("car", id, `Autó törölve: ${c.plate}`);
  revalidatePath("/autok");
  // DeleteButton moves on to the list (replacing this page in the history).
  return { ok: true };
}
