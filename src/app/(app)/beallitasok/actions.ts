"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import type { ActionResult } from "@/components/form";
import { addressShape, parseForm } from "@/lib/form-data";
import { logChange, requireAuth } from "@/lib/session";

const SettingsForm = z.object({
  ...addressShape,
  arrivalBufferMin: z.coerce.number().int().min(0).max(120),
  driveBufferMin: z.coerce.number().int().min(0).max(120),
  gatherMin: z.coerce.number().int().min(0).max(120),
});

export async function saveSettings(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const parsed = parseForm(SettingsForm, fd);
  if (!parsed.success) return { error: parsed.error };
  const { address, lat, lng, ...buffers } = parsed.data;
  const values = { practiceRoomAddress: address, practiceRoomLat: lat, practiceRoomLng: lng, ...buffers };
  await db
    .insert(schema.settings)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: schema.settings.id, set: values });
  await logChange("settings", "1", "Beállítások módosítva");
  revalidatePath("/", "layout");
  return { ok: true };
}
