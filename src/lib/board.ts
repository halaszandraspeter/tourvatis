import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Leg } from "@/db/schema";

async function legCarIds(eventId: string, leg: Leg) {
  const rows = await db
    .select({ id: schema.eventCar.id })
    .from(schema.eventCar)
    .where(and(eq(schema.eventCar.eventId, eventId), eq(schema.eventCar.leg, leg)));
  return rows.map((r) => r.id);
}

/** A person is in at most one car per leg: take them out of every role on that leg. */
export async function removePersonFromLeg(eventId: string, leg: Leg, personId: string) {
  const ids = await legCarIds(eventId, leg);
  if (!ids.length) return;
  await db
    .delete(schema.eventSeat)
    .where(and(inArray(schema.eventSeat.eventCarId, ids), eq(schema.eventSeat.personId, personId)));
  await db
    .update(schema.eventCar)
    .set({ driverId: null })
    .where(and(inArray(schema.eventCar.id, ids), eq(schema.eventCar.driverId, personId)));
}

/** Regenerate the return leg as a copy of the outbound one: same cars, drivers, seats, stops, gear. */
export async function mirrorReturnLeg(eventId: string) {
  await db.delete(schema.eventCar).where(and(eq(schema.eventCar.eventId, eventId), eq(schema.eventCar.leg, "back")));
  await db.delete(schema.eventBundle).where(and(eq(schema.eventBundle.eventId, eventId), eq(schema.eventBundle.leg, "back")));
  const outCars = await db
    .select()
    .from(schema.eventCar)
    .where(and(eq(schema.eventCar.eventId, eventId), eq(schema.eventCar.leg, "out")));
  if (!outCars.length) return;
  const outSeats = await db.select().from(schema.eventSeat).where(inArray(schema.eventSeat.eventCarId, outCars.map((c) => c.id)));
  const outBundles = await db
    .select()
    .from(schema.eventBundle)
    .where(and(eq(schema.eventBundle.eventId, eventId), eq(schema.eventBundle.leg, "out")));

  const backCars = await db
    .insert(schema.eventCar)
    .values(outCars.map((c) => ({ eventId, leg: "back" as const, carId: c.carId, driverId: c.driverId, sort: c.sort })))
    .returning();
  const map = new Map(outCars.map((c) => [c.id, backCars.find((b) => b.carId === c.carId)!.id]));
  if (outSeats.length) {
    await db
      .insert(schema.eventSeat)
      .values(outSeats.map((s) => ({ eventCarId: map.get(s.eventCarId)!, personId: s.personId, stop: s.stop, sort: s.sort })));
  }
  if (outBundles.length) {
    await db
      .insert(schema.eventBundle)
      .values(outBundles.map((b) => ({ eventId, leg: "back" as const, bundleId: b.bundleId, eventCarId: map.get(b.eventCarId)! })));
  }
}

