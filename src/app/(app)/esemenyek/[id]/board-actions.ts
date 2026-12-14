"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { Leg } from "@/db/schema";
import { logChange, requireAuth } from "@/lib/session";
import { recomputeEvent } from "@/lib/recompute";
import { stopLabel } from "@/lib/labels";
import { mirrorReturnLeg, removePersonFromLeg } from "@/lib/board";
import { autoAssignForCar } from "@/lib/gear-server";

const legEnum = z.enum(["out", "back"]);
const optId = z.preprocess((v) => (v === "" || v == null ? null : v), z.uuid().nullable());

const Op = z.discriminatedUnion("op", [
  z.object({ op: z.literal("addCar"), eventId: z.uuid(), leg: legEnum, carId: z.uuid() }),
  z.object({ op: z.literal("removeCar"), eventCarId: z.uuid() }),
  z.object({ op: z.literal("setDriver"), eventCarId: z.uuid(), personId: optId }),
  z.object({
    op: z.literal("placePerson"),
    eventId: z.uuid(),
    leg: legEnum,
    personId: z.uuid(),
    /** null = back to the pool */
    eventCarId: optId,
    role: z.enum(["driver", "passenger"]).default("passenger"),
  }),
  z.object({ op: z.literal("setStop"), seatId: z.uuid(), stop: z.enum(["none", "home", "enroute"]) }),
  z.object({ op: z.literal("placeBundle"), eventId: z.uuid(), leg: legEnum, bundleId: z.uuid(), eventCarId: optId }),
  z.object({ op: z.literal("mirrorReturn"), eventId: z.uuid() }),
  z.object({ op: z.literal("clearReturn"), eventId: z.uuid() }),
]);
export type BoardOp = z.input<typeof Op>;

async function carRow(eventCarId: string) {
  const [r] = await db
    .select({ ec: schema.eventCar, plate: schema.car.plate, ownerId: schema.car.ownerId })
    .from(schema.eventCar)
    .innerJoin(schema.car, eq(schema.eventCar.carId, schema.car.id))
    .where(eq(schema.eventCar.id, eventCarId));
  return r ?? null;
}

const nameOf = async (personId: string | null) => {
  if (!personId) return "–";
  const [p] = await db.select({ name: schema.person.name }).from(schema.person).where(eq(schema.person.id, personId));
  return p?.name ?? "?";
};

/**
 * Putting someone into a car means they come: people not (yet) on the event, e.g. a guest added
 * to the people list later, are added as attending. Returns true if they were not attending before.
 */
async function ensureAttending(eventId: string, personId: string) {
  const [before] = await db
    .select({ attending: schema.eventPerson.attending })
    .from(schema.eventPerson)
    .where(and(eq(schema.eventPerson.eventId, eventId), eq(schema.eventPerson.personId, personId)));
  if (before?.attending) return false;
  await db
    .insert(schema.eventPerson)
    .values({ eventId, personId, attending: true })
    .onConflictDoUpdate({ target: [schema.eventPerson.eventId, schema.eventPerson.personId], set: { attending: true } });
  return true;
}

const legLabel = (leg: Leg) => (leg === "out" ? "odaút" : "visszaút");

/** One entry point for every board change (forms and drag & drop). */
export async function boardAction(fd: FormData): Promise<{ error?: string }> {
  await requireAuth();
  const parsed = Op.safeParse(Object.fromEntries(fd.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Hibás művelet" };
  const op = parsed.data;

  let eventId: string;
  let leg: Leg | null = null;
  let summary = "";
  /** Outbound car whose riders changed → pre-fill gear that is already in it / at a rider's home. */
  let touchedCar: string | null = null;

  switch (op.op) {
    case "addCar": {
      eventId = op.eventId;
      leg = op.leg;
      const [carInfo] = await db.select().from(schema.car).where(eq(schema.car.id, op.carId));
      if (!carInfo) return { error: "Ismeretlen autó" };
      const [{ n }] = await db
        .select({ n: count() })
        .from(schema.eventCar)
        .where(and(eq(schema.eventCar.eventId, eventId), eq(schema.eventCar.leg, leg)));
      // Owner drives by default, if they come to this event.
      const [owner] = await db
        .select()
        .from(schema.eventPerson)
        .where(and(eq(schema.eventPerson.eventId, eventId), eq(schema.eventPerson.personId, carInfo.ownerId), eq(schema.eventPerson.attending, true)));
      if (owner) await removePersonFromLeg(eventId, leg, carInfo.ownerId);
      const [inserted] = await db
        .insert(schema.eventCar)
        .values({ eventId, leg, carId: op.carId, driverId: owner ? carInfo.ownerId : null, sort: n })
        .onConflictDoNothing()
        .returning({ id: schema.eventCar.id });
      touchedCar = inserted?.id ?? null;
      summary = `${carInfo.plate} hozzáadva (${legLabel(leg)})`;
      break;
    }
    case "removeCar": {
      const r = await carRow(op.eventCarId);
      if (!r) return {};
      eventId = r.ec.eventId;
      leg = r.ec.leg;
      await db.delete(schema.eventCar).where(eq(schema.eventCar.id, op.eventCarId));
      summary = `${r.plate} levéve (${legLabel(leg)})`;
      break;
    }
    case "setDriver": {
      const r = await carRow(op.eventCarId);
      if (!r) return {};
      eventId = r.ec.eventId;
      leg = r.ec.leg;
      const joined = op.personId ? await ensureAttending(eventId, op.personId) : false;
      if (op.personId) await removePersonFromLeg(eventId, leg, op.personId);
      await db.update(schema.eventCar).set({ driverId: op.personId }).where(eq(schema.eventCar.id, op.eventCarId));
      touchedCar = op.eventCarId;
      summary = `${r.plate} sofőr: ${await nameOf(op.personId)} (${legLabel(leg)})${joined ? " · résztvevő lett" : ""}`;
      break;
    }
    case "placePerson": {
      eventId = op.eventId;
      leg = op.leg;
      await removePersonFromLeg(eventId, leg, op.personId);
      const name = await nameOf(op.personId);
      if (!op.eventCarId) {
        summary = `${name} kivéve az autóból (${legLabel(leg)})`;
        break;
      }
      const r = await carRow(op.eventCarId);
      if (!r || r.ec.eventId !== eventId || r.ec.leg !== leg) return { error: "Ismeretlen autó" };
      touchedCar = op.eventCarId;
      const joined = await ensureAttending(eventId, op.personId);
      if (op.role === "driver") {
        await db.update(schema.eventCar).set({ driverId: op.personId }).where(eq(schema.eventCar.id, op.eventCarId));
        summary = `${r.plate} sofőr: ${name} (${legLabel(leg)})`;
      } else {
        const [{ n }] = await db.select({ n: count() }).from(schema.eventSeat).where(eq(schema.eventSeat.eventCarId, op.eventCarId));
        await db.insert(schema.eventSeat).values({ eventCarId: op.eventCarId, personId: op.personId, sort: n });
        summary = `${name} → ${r.plate} (${legLabel(leg)})`;
      }
      if (joined) summary += " · résztvevő lett";
      break;
    }
    case "setStop": {
      const [seat] = await db
        .select({ seat: schema.eventSeat, ec: schema.eventCar, plate: schema.car.plate })
        .from(schema.eventSeat)
        .innerJoin(schema.eventCar, eq(schema.eventSeat.eventCarId, schema.eventCar.id))
        .innerJoin(schema.car, eq(schema.eventCar.carId, schema.car.id))
        .where(eq(schema.eventSeat.id, op.seatId));
      if (!seat) return {};
      eventId = seat.ec.eventId;
      leg = seat.ec.leg;
      await db.update(schema.eventSeat).set({ stop: op.stop }).where(eq(schema.eventSeat.id, op.seatId));
      summary = `${await nameOf(seat.seat.personId)} (${seat.plate}): ${stopLabel[leg][op.stop]}`;
      break;
    }
    case "placeBundle": {
      eventId = op.eventId;
      leg = op.leg;
      await db
        .delete(schema.eventBundle)
        .where(and(eq(schema.eventBundle.eventId, eventId), eq(schema.eventBundle.leg, leg), eq(schema.eventBundle.bundleId, op.bundleId)));
      const [b] = await db.select({ name: schema.bundle.name }).from(schema.bundle).where(eq(schema.bundle.id, op.bundleId));
      if (op.eventCarId) {
        const r = await carRow(op.eventCarId);
        if (!r || r.ec.eventId !== eventId || r.ec.leg !== leg) return { error: "Ismeretlen autó" };
        await db.insert(schema.eventBundle).values({ eventId, leg, bundleId: op.bundleId, eventCarId: op.eventCarId });
        summary = `${b?.name ?? "?"} → ${r.plate} (${legLabel(leg)})`;
      } else summary = `${b?.name ?? "?"} kivéve (${legLabel(leg)})`;
      break;
    }
    case "mirrorReturn": {
      eventId = op.eventId;
      await mirrorReturnLeg(eventId);
      await db.update(schema.event).set({ returnMode: "mirror" }).where(eq(schema.event.id, eventId));
      summary = "Visszaút = odaút (tükrözve)";
      break;
    }
    case "clearReturn": {
      eventId = op.eventId;
      await db.delete(schema.eventCar).where(and(eq(schema.eventCar.eventId, eventId), eq(schema.eventCar.leg, "back")));
      await db.delete(schema.eventBundle).where(and(eq(schema.eventBundle.eventId, eventId), eq(schema.eventBundle.leg, "back")));
      await db.update(schema.event).set({ returnMode: "custom" }).where(eq(schema.event.id, eventId));
      summary = "Visszaút újrakezdve üresen";
      break;
    }
  }

  if (leg === "out" && touchedCar) {
    const added = await autoAssignForCar(eventId, touchedCar);
    if (added.length) summary += ` (+${added.length} cucc automatikusan)`;
  }
  if (leg === "out") {
    const [ev] = await db.select({ returnMode: schema.event.returnMode }).from(schema.event).where(eq(schema.event.id, eventId));
    if (ev?.returnMode === "mirror") await mirrorReturnLeg(eventId);
  } else if (leg === "back") {
    await db.update(schema.event).set({ returnMode: "custom" }).where(eq(schema.event.id, eventId));
  }

  await recomputeEvent(eventId);
  const [ev] = await db.select({ title: schema.event.title }).from(schema.event).where(eq(schema.event.id, eventId));
  await logChange("event", eventId, `${ev?.title ?? ""} · ${summary}`);
  revalidatePath(`/esemenyek/${eventId}`);
  revalidatePath("/");
  return {};
}

/** Form-compatible wrapper (no return value) for plain <form action>. */
export async function boardFormAction(fd: FormData) {
  await boardAction(fd);
}
