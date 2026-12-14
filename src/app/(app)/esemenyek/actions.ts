"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, asc, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { ActionResult } from "@/components/form";
import { addressShape, checkbox, isUuid, optNumber, optText, parseForm } from "@/lib/form-data";
import { travelModes } from "@/lib/labels";
import { addDefaultAttendees, recomputeEvent } from "@/lib/recompute";
import { copyBoardFromEvent, mirrorReturnLeg, removePersonFromLeg } from "@/lib/board";
import { logChange, requireAuth } from "@/lib/session";
import { formatDateTime, formatTime, parseLocalDateTime, resolveNearTime } from "@/lib/time";

const localDateTime = (msg: string) =>
  z.string().transform((v, ctx) => {
    const d = parseLocalDateTime(v);
    if (!d) {
      ctx.addIssue({ code: "custom", message: msg });
      return z.NEVER;
    }
    return d;
  });

const optUuid = z.preprocess((v) => (v === "" ? null : v), z.uuid().nullable());

// ---------- chaining ----------

/**
 * Validate a "continue from" link and make the previous event end with "continue"
 * (no drive home / unloading: the gear stays in the cars). Returns an error text or null.
 */
async function linkPrevious(previousEventId: string, eventId: string | null, showStart: Date): Promise<string | null> {
  if (previousEventId === eventId) return "Egy esemény nem folytathatja önmagát";
  const [prev] = await db.select().from(schema.event).where(eq(schema.event.id, previousEventId));
  if (!prev) return "Az előző esemény nem létezik";
  if (prev.showStart.getTime() >= showStart.getTime()) return "Az előző eseménynek korábban kell lennie";
  if (prev.endMode !== "continue") {
    await db.update(schema.event).set({ endMode: "continue" }).where(eq(schema.event.id, prev.id));
    await recomputeEvent(prev.id);
    await logChange("event", prev.id, `${prev.title}: tovább megyünk (folytatás a következő eseménnyel)`);
    revalidatePath(`/esemenyek/${prev.id}`);
  }
  return null;
}

// ---------- create ----------

const CreateEvent = z.object({
  title: optText,
  venueId: optUuid,
  templateId: z.uuid("Válassz sablont"),
  showStart: localDateTime("Add meg a koncert kezdését"),
  previousEventId: optUuid.optional(),
});

export async function createEvent(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const parsed = parseForm(CreateEvent, fd);
  if (!parsed.success) return { error: parsed.error };
  const { title, venueId, templateId, showStart, previousEventId } = parsed.data;
  if (previousEventId) {
    const err = await linkPrevious(previousEventId, null, showStart);
    if (err) return { error: err };
  }

  const [template] = await db.select().from(schema.template).where(eq(schema.template.id, templateId));
  if (!template) return { error: "A sablon nem létezik" };
  const tSteps = await db
    .select()
    .from(schema.templateStep)
    .where(eq(schema.templateStep.templateId, templateId))
    .orderBy(asc(schema.templateStep.sort));

  let name = title;
  if (!name && venueId) {
    const [v] = await db.select({ name: schema.venue.name }).from(schema.venue).where(eq(schema.venue.id, venueId));
    name = v?.name ?? null;
  }
  name ??= "Koncert";

  const [ev] = await db
    .insert(schema.event)
    .values({
      title: name,
      venueId,
      templateId,
      showStart,
      endMode: template.endMode,
      ...(previousEventId ? { startMode: "previous_event" as const, previousEventId } : {}),
    })
    .returning({ id: schema.event.id });
  if (tSteps.length) {
    await db.insert(schema.eventStep).values(
      tSteps.map((s) => ({
        eventId: ev.id,
        kind: s.kind,
        label: s.label,
        durationMin: s.durationMin,
        bufferMin: s.bufferMin,
        sort: s.sort,
      })),
    );
  }
  await addDefaultAttendees(ev.id);
  if (previousEventId) await copyBoardFromEvent(previousEventId, ev.id);
  await recomputeEvent(ev.id);
  await logChange("event", ev.id, `Új esemény: ${name}, ${formatDateTime(showStart)}`);
  revalidatePath("/esemenyek");
  redirect(`/esemenyek/${ev.id}`);
}

// ---------- event details ----------

const UpdateEvent = z
  .object({
    id: z.uuid(),
    title: z.string().trim().min(1, "Név kötelező"),
    venueId: optUuid,
    showStart: localDateTime("Add meg a koncert kezdését"),
    endMode: z.enum(["return", "continue"]),
    startMode: z.enum(["practice_room", "previous_event", "custom"]).catch("practice_room"),
    previousEventId: optUuid.catch(null),
    /** custom start point (the AddressInput posts address / lat / lng) */
    ...addressShape,
    parkingAddress: optText,
    parkingLat: optNumber,
    parkingLng: optNumber,
    parkingNotes: optText,
    preload: checkbox,
    preloadStart: z.string().catch(""),
    preloadDurationMin: z.coerce.number().int().min(0).max(600).catch(45),
    notes: optText,
  })
  .transform((v, ctx) => {
    let preloadStart: Date | null = null;
    if (v.preload) {
      preloadStart = parseLocalDateTime(v.preloadStart);
      if (!preloadStart) {
        ctx.addIssue({ code: "custom", message: "Add meg az előpakolás időpontját" });
        return z.NEVER;
      }
    }
    if (v.startMode === "previous_event" && !v.previousEventId) {
      ctx.addIssue({ code: "custom", message: "Válaszd ki az előző eseményt" });
      return z.NEVER;
    }
    if (v.startMode === "custom" && !v.address) {
      ctx.addIssue({ code: "custom", message: "Add meg az indulási címet" });
      return z.NEVER;
    }
    const custom = v.startMode === "custom";
    return {
      id: v.id,
      title: v.title,
      venueId: v.venueId,
      showStart: v.showStart,
      endMode: v.endMode,
      startMode: v.startMode,
      previousEventId: v.startMode === "previous_event" ? v.previousEventId : null,
      startAddress: custom ? v.address : null,
      startLat: custom ? v.lat : null,
      startLng: custom ? v.lng : null,
      parkingAddress: v.parkingAddress,
      parkingLat: v.parkingAddress ? v.parkingLat : null,
      parkingLng: v.parkingAddress ? v.parkingLng : null,
      parkingNotes: v.parkingNotes,
      preloadStart,
      preloadDurationMin: v.preload ? v.preloadDurationMin : null,
      notes: v.notes,
    };
  });

export async function updateEvent(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const parsed = parseForm(UpdateEvent, fd);
  if (!parsed.success) return { error: parsed.error };
  const { id, ...values } = parsed.data;
  const [before] = await db.select().from(schema.event).where(eq(schema.event.id, id));
  if (!before) return { error: "Az esemény nem létezik" };
  if (values.previousEventId && values.previousEventId !== before.previousEventId) {
    const err = await linkPrevious(values.previousEventId, id, values.showStart);
    if (err) return { error: err };
  }
  await db.update(schema.event).set(values).where(eq(schema.event.id, id));

  const changes: string[] = [];
  if (before.showStart.getTime() !== values.showStart.getTime())
    changes.push(`koncertkezdés ${formatDateTime(before.showStart)} → ${formatDateTime(values.showStart)}`);
  if ((before.preloadStart == null) !== (values.preloadStart == null))
    changes.push(values.preloadStart ? "előző napi bepakolás be" : "előző napi bepakolás ki");
  if (before.startMode !== values.startMode || before.previousEventId !== values.previousEventId || before.startAddress !== values.startAddress)
    changes.push(
      values.startMode === "practice_room" ? "indulás a próbateremből"
      : values.startMode === "custom" ? `indulás innen: ${values.startAddress}`
      : "indulás az előző esemény helyszínéről",
    );
  if (before.parkingAddress !== values.parkingAddress || before.parkingNotes !== values.parkingNotes) changes.push("parkolás");
  if (before.endMode !== values.endMode) changes.push(values.endMode === "continue" ? "tovább megyünk" : "vissza a próbaterembe");
  await recomputeEvent(id);
  await logChange("event", id, `${values.title}: ${changes.length ? changes.join(", ") : "adatok módosítva"}`);
  revalidatePath(`/esemenyek/${id}`);
  revalidatePath("/esemenyek");
  return { ok: true };
}

export async function deleteEvent(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const id = String(fd.get("id"));
  if (!isUuid(id)) return { error: "Ismeretlen esemény" };
  // Follow-up gigs lose their start point: they start from the practice room again.
  const followers = await db
    .update(schema.event)
    .set({ startMode: "practice_room", previousEventId: null })
    .where(eq(schema.event.previousEventId, id))
    .returning({ id: schema.event.id });
  const [e] = await db.delete(schema.event).where(eq(schema.event.id, id)).returning();
  for (const f of followers) await recomputeEvent(f.id);
  if (e) await logChange("event", id, `Esemény törölve: ${e.title}, ${formatDateTime(e.showStart)}`);
  revalidatePath("/esemenyek");
  redirect("/esemenyek");
}

// ---------- steps ----------

async function stepWithEvent(stepId: string) {
  const [row] = await db
    .select({ step: schema.eventStep, event: schema.event })
    .from(schema.eventStep)
    .innerJoin(schema.event, eq(schema.eventStep.eventId, schema.event.id))
    .where(eq(schema.eventStep.id, stepId));
  return row ?? null;
}

const UpdateStep = z.object({
  id: z.uuid(),
  label: z.string().trim().min(1, "Név kötelező"),
  durationMin: z.coerce.number().int().min(0).max(24 * 60),
  bufferMin: z.coerce.number().int().min(0).max(240).catch(0),
  /** HH:MM as shown, and the computed start it was shown for (ISO). */
  time: z.string().catch(""),
  shownTime: z.string().catch(""),
  computedStart: z.string().catch(""),
  skipped: checkbox,
});

/** Editing the time field pins the step; other fields keep the pin state. */
export async function updateStep(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const parsed = parseForm(UpdateStep, fd);
  if (!parsed.success) return { error: parsed.error };
  const v = parsed.data;
  const row = await stepWithEvent(v.id);
  if (!row) return { error: "A lépés nem létezik" };

  let pinnedAt = row.step.pinnedAt;
  if (row.step.kind !== "show" && v.time && v.time !== v.shownTime) {
    const near = v.computedStart ? new Date(v.computedStart) : row.event.showStart;
    pinnedAt = resolveNearTime(v.time, near);
    if (!pinnedAt) return { error: "Hibás időpont (ÓÓ:PP)" };
  }

  await db
    .update(schema.eventStep)
    .set({ label: v.label, durationMin: v.durationMin, bufferMin: v.bufferMin, skipped: v.skipped, pinnedAt })
    .where(eq(schema.eventStep.id, v.id));

  const parts: string[] = [];
  if (pinnedAt && pinnedAt.getTime() !== row.step.pinnedAt?.getTime()) parts.push(`rögzítve ${formatTime(pinnedAt)}`);
  if (v.durationMin !== row.step.durationMin) parts.push(`${row.step.durationMin} → ${v.durationMin} perc`);
  if (v.skipped !== row.step.skipped) parts.push(v.skipped ? "kihagyva" : "visszakapcsolva");
  if (v.label !== row.step.label) parts.push(`átnevezve: ${v.label}`);
  await recomputeEvent(row.event.id);
  if (parts.length) await logChange("event", row.event.id, `${row.event.title} · ${row.step.label}: ${parts.join(", ")}`);
  revalidatePath(`/esemenyek/${row.event.id}`);
  return { ok: true };
}

export async function unpinStep(fd: FormData) {
  await requireAuth();
  const row = await stepWithEvent(String(fd.get("id")));
  if (!row) return;
  await db.update(schema.eventStep).set({ pinnedAt: null }).where(eq(schema.eventStep.id, row.step.id));
  await recomputeEvent(row.event.id);
  await logChange("event", row.event.id, `${row.event.title} · ${row.step.label}: rögzítés feloldva`);
  revalidatePath(`/esemenyek/${row.event.id}`);
}

export async function deleteStep(fd: FormData) {
  await requireAuth();
  const row = await stepWithEvent(String(fd.get("id")));
  if (!row || row.step.kind === "show") return;
  await db.delete(schema.eventStep).where(eq(schema.eventStep.id, row.step.id));
  await recomputeEvent(row.event.id);
  await logChange("event", row.event.id, `${row.event.title} · lépés törölve: ${row.step.label}`);
  revalidatePath(`/esemenyek/${row.event.id}`);
}

const AddStep = z.object({
  eventId: z.uuid(),
  afterStepId: z.uuid("Válaszd ki, melyik lépés után"),
  label: z.string().trim().min(1, "Név kötelező"),
  durationMin: z.coerce.number().int().min(0).max(24 * 60),
});

export async function addStep(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const parsed = parseForm(AddStep, fd);
  if (!parsed.success) return { error: parsed.error };
  const { eventId, afterStepId, label, durationMin } = parsed.data;
  const [after] = await db
    .select()
    .from(schema.eventStep)
    .where(and(eq(schema.eventStep.id, afterStepId), eq(schema.eventStep.eventId, eventId)));
  if (!after) return { error: "Ismeretlen lépés" };
  await db
    .update(schema.eventStep)
    .set({ sort: sql`${schema.eventStep.sort} + 1` })
    .where(and(eq(schema.eventStep.eventId, eventId), gt(schema.eventStep.sort, after.sort)));
  await db.insert(schema.eventStep).values({ eventId, kind: "custom", label, durationMin, sort: after.sort + 1 });
  await recomputeEvent(eventId);
  await logChange("event", eventId, `Új lépés: ${label} (${durationMin} perc), ${after.label} után`);
  revalidatePath(`/esemenyek/${eventId}`);
  return { ok: true };
}

// ---------- routes & attendees ----------

/** "Menetidők frissítése": recompute everything, bypassing the route cache. */
export async function refreshRoutes(fd: FormData) {
  await requireAuth();
  const id = String(fd.get("id"));
  await recomputeEvent(id, { force: true });
  revalidatePath(`/esemenyek/${id}`);
}

const UpdateAttendee = z.object({
  id: z.uuid(),
  attending: checkbox,
  goesDirect: checkbox,
  travelMode: z.preprocess((v) => (v === "" ? null : v), z.enum(travelModes).nullable()),
  ...addressShape,
});

export async function updateAttendee(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const parsed = parseForm(UpdateAttendee, fd);
  if (!parsed.success) return { error: parsed.error };
  const v = parsed.data;
  const [row] = await db
    .select({ ep: schema.eventPerson, person: schema.person, event: schema.event })
    .from(schema.eventPerson)
    .innerJoin(schema.person, eq(schema.eventPerson.personId, schema.person.id))
    .innerJoin(schema.event, eq(schema.eventPerson.eventId, schema.event.id))
    .where(eq(schema.eventPerson.id, v.id));
  if (!row) return { error: "Ismeretlen résztvevő" };

  await db
    .update(schema.eventPerson)
    .set({
      attending: v.attending,
      goesDirect: v.goesDirect,
      travelMode: v.travelMode,
      originAddress: v.address,
      originLat: v.address ? v.lat : null,
      originLng: v.address ? v.lng : null,
    })
    .where(eq(schema.eventPerson.id, v.id));
  if (!v.attending && row.ep.attending) {
    // Someone who isn't coming can't sit in a car.
    await removePersonFromLeg(row.event.id, "out", row.person.id);
    await removePersonFromLeg(row.event.id, "back", row.person.id);
    if (row.event.returnMode === "mirror") await mirrorReturnLeg(row.event.id);
  }
  await recomputeEvent(row.event.id);

  const parts: string[] = [];
  if (v.attending !== row.ep.attending) parts.push(v.attending ? "jön" : "nem jön");
  if (v.goesDirect !== row.ep.goesDirect) parts.push(v.goesDirect ? "egyenesen a helyszínre megy" : "a próbaterembe jön");
  if (v.travelMode !== row.ep.travelMode) parts.push("közlekedés módosítva");
  if (v.address !== row.ep.originAddress) parts.push(v.address ? `indul: ${v.address}` : "otthonról indul");
  await logChange("event", row.event.id, `${row.event.title} · ${row.person.name}: ${parts.join(", ") || "módosítva"}`);
  revalidatePath(`/esemenyek/${row.event.id}`);
  revalidatePath("/");
  return { ok: true };
}

export async function addAttendee(fd: FormData) {
  await requireAuth();
  const eventId = String(fd.get("eventId"));
  const personId = String(fd.get("personId"));
  if (!personId) return;
  await db
    .insert(schema.eventPerson)
    .values({ eventId, personId })
    .onConflictDoUpdate({ target: [schema.eventPerson.eventId, schema.eventPerson.personId], set: { attending: true } });
  await recomputeEvent(eventId);
  const [p] = await db.select({ name: schema.person.name }).from(schema.person).where(eq(schema.person.id, personId));
  await logChange("event", eventId, `Résztvevő hozzáadva: ${p?.name ?? "?"}`);
  revalidatePath(`/esemenyek/${eventId}`);
}
