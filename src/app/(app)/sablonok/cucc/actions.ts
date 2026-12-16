"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { ActionResult } from "@/components/form";
import { isUuid, optText, parseForm, reqText } from "@/lib/form-data";
import { logChange, requireAuth } from "@/lib/session";

const GearTemplateForm = z.object({
  id: z.string().optional(),
  name: reqText("Név kötelező"),
  notes: optText,
});

export async function saveGearTemplate(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const parsed = parseForm(GearTemplateForm, fd);
  if (!parsed.success) return { error: parsed.error };
  const { id, ...values } = parsed.data;
  const bundleIds = [...new Set(fd.getAll("bundleIds").map(String).filter(isUuid))];
  let templateId = id;
  if (templateId) {
    await db.update(schema.gearTemplate).set(values).where(eq(schema.gearTemplate.id, templateId));
    await db.delete(schema.gearTemplateBundle).where(eq(schema.gearTemplateBundle.templateId, templateId));
    await logChange("gear_template", templateId, `Cucc sablon módosítva: ${values.name} (${bundleIds.length} cucc)`);
  } else {
    const [t] = await db.insert(schema.gearTemplate).values(values).returning({ id: schema.gearTemplate.id });
    templateId = t.id;
    await logChange("gear_template", templateId, `Új cucc sablon: ${values.name} (${bundleIds.length} cucc)`);
  }
  if (bundleIds.length) {
    await db.insert(schema.gearTemplateBundle).values(bundleIds.map((bundleId) => ({ templateId: templateId!, bundleId })));
  }
  revalidatePath("/sablonok");
  redirect("/sablonok");
}

export async function deleteGearTemplate(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const id = String(fd.get("id"));
  const [t] = await db.delete(schema.gearTemplate).where(eq(schema.gearTemplate.id, id)).returning();
  if (t) await logChange("gear_template", id, `Cucc sablon törölve: ${t.name}`);
  revalidatePath("/sablonok");
  // DeleteButton moves on to the list (replacing this page in the history).
  return { ok: true };
}
