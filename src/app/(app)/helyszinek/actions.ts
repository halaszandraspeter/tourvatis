"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { ActionResult } from "@/components/form";
import { addressShape, optText, parseForm, reqText } from "@/lib/form-data";
import { logChange, requireAuth } from "@/lib/session";

const VenueForm = z.object({
  id: z.string().optional(),
  name: reqText("Név kötelező"),
  ...addressShape,
  address: reqText("Cím kötelező"),
  parkingNotes: optText,
  contactName: optText,
  contactPhone: optText,
  notes: optText,
});

export async function saveVenue(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const parsed = parseForm(VenueForm, fd);
  if (!parsed.success) return { error: parsed.error };
  const { id, ...values } = parsed.data;
  if (id) {
    await db.update(schema.venue).set(values).where(eq(schema.venue.id, id));
    await logChange("venue", id, `Helyszín módosítva: ${values.name}`);
  } else {
    const [v] = await db.insert(schema.venue).values(values).returning({ id: schema.venue.id });
    await logChange("venue", v.id, `Új helyszín: ${values.name}`);
    // Created from the new-event page: go back there with the new venue selected.
    const next = String(fd.get("next") ?? "");
    if (next === "/esemenyek/uj") {
      revalidatePath("/helyszinek");
      redirect(`/esemenyek/uj?venue=${v.id}`);
    }
  }
  revalidatePath("/helyszinek");
  redirect("/helyszinek");
}

export async function deleteVenue(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const id = String(fd.get("id"));
  const [v] = await db.delete(schema.venue).where(eq(schema.venue.id, id)).returning();
  if (v) await logChange("venue", id, `Helyszín törölve: ${v.name}`);
  revalidatePath("/helyszinek");
  // DeleteButton moves on to the list (replacing this page in the history).
  return { ok: true };
}
