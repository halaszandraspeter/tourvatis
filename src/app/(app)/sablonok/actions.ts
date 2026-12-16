"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { ActionResult } from "@/components/form";
import { optText, parseForm, reqText } from "@/lib/form-data";
import { moveCargos, movePlaces, stepKinds } from "@/lib/labels";
import { logChange, requireAuth } from "@/lib/session";

const Step = z.object({
  kind: z.enum(stepKinds),
  label: z.string().trim().min(1, "Minden lépésnek legyen neve"),
  durationMin: z.coerce.number().int().min(0).max(24 * 60),
  bufferMin: z.coerce.number().int().min(0).max(240).catch(0),
  moveFrom: z.enum(movePlaces).nullable().catch(null),
  moveTo: z.enum(movePlaces).nullable().catch(null),
  cargo: z.enum(moveCargos).nullable().catch(null),
});

const TemplateForm = z.object({
  id: z.string().optional(),
  name: reqText("Név kötelező"),
  endMode: z.enum(["return", "continue"]),
  notes: optText,
  steps: z
    .string()
    .transform((s, ctx) => {
      try {
        return JSON.parse(s) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "Hibás lépéslista" });
        return z.NEVER;
      }
    })
    .pipe(
      z
        .array(Step)
        .min(1, "Legalább egy lépés kell")
        .refine((a) => a.filter((s) => s.kind === "show").length === 1, "Pontosan egy „Koncert” lépés kell (ehhez igazodik minden)")
        .refine((a) => a.every((s) => s.kind !== "move" || (s.moveFrom && s.moveTo && s.moveFrom !== s.moveTo)), "Minden utazásnak legyen két különböző vége"),
    ),
});

export async function saveTemplate(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const parsed = parseForm(TemplateForm, fd);
  if (!parsed.success) return { error: parsed.error };
  const { id, steps, ...values } = parsed.data;

  let templateId = id;
  if (templateId) {
    await db.update(schema.template).set(values).where(eq(schema.template.id, templateId));
    await db.delete(schema.templateStep).where(eq(schema.templateStep.templateId, templateId));
    await logChange("template", templateId, `Sablon módosítva: ${values.name}`);
  } else {
    const [t] = await db.insert(schema.template).values(values).returning({ id: schema.template.id });
    templateId = t.id;
    await logChange("template", templateId, `Új sablon: ${values.name}`);
  }
  // Steps already applied to events are copies, so editing a template never changes existing events.
  await db.insert(schema.templateStep).values(steps.map((s, i) => ({ ...s, templateId: templateId!, sort: i })));
  revalidatePath("/sablonok");
  redirect("/sablonok");
}

export async function deleteTemplate(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const id = String(fd.get("id"));
  const [t] = await db.delete(schema.template).where(eq(schema.template.id, id)).returning();
  if (t) await logChange("template", id, `Sablon törölve: ${t.name}`);
  revalidatePath("/sablonok");
  // DeleteButton moves on to the list (replacing this page in the history).
  return { ok: true };
}
