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
  await Promise.all([
    db.delete(schema.eventSeat).where(and(inArray(schema.eventSeat.eventCarId, ids), eq(schema.eventSeat.personId, personId))),
    db
      .update(schema.eventCar)
      .set({ driverId: null })
      .where(and(inArray(schema.eventCar.id, ids), eq(schema.eventCar.driverId, personId))),
  ]);
}

/** Regenerate the return leg as a copy of the outbound one: same cars, drivers, seats, stops, gear. */
export async function mirrorReturnLeg(eventId: string) {
  const [, , outCars, outBundles] = await Promise.all([
    db.delete(schema.eventCar).where(and(eq(schema.eventCar.eventId, eventId), eq(schema.eventCar.leg, "back"))),
    db.delete(schema.eventBundle).where(and(eq(schema.eventBundle.eventId, eventId), eq(schema.eventBundle.leg, "back"))),
    db.select().from(schema.eventCar).where(and(eq(schema.eventCar.eventId, eventId), eq(schema.eventCar.leg, "out"))),
    db.select().from(schema.eventBundle).where(and(eq(schema.eventBundle.eventId, eventId), eq(schema.eventBundle.leg, "out"))),
  ]);
  if (!outCars.length) return;
  const outSeats = await db.select().from(schema.eventSeat).where(inArray(schema.eventSeat.eventCarId, outCars.map((c) => c.id)));

  const backCars = await db
    .insert(schema.eventCar)
    .values(outCars.map((c) => ({ eventId, leg: "back" as const, carId: c.carId, driverId: c.driverId, sort: c.sort })))
    .returning();
  const map = new Map(outCars.map((c) => [c.id, backCars.find((b) => b.carId === c.carId)!.id]));
  await Promise.all([
    outSeats.length
      ? db.insert(schema.eventSeat).values(outSeats.map((s) => ({ eventCarId: map.get(s.eventCarId)!, personId: s.personId, stop: s.stop, sort: s.sort })))
      : null,
    outBundles.length
      ? db.insert(schema.eventBundle).values(outBundles.map((b) => ({ eventId, leg: "back" as const, bundleId: b.bundleId, eventCarId: map.get(b.eventCarId)! })))
      : null,
  ]);
}


/**
 * Chained gigs: start a new event with the people, cars, seats and gear the previous event
 * ended with (its return board, or its outbound board when there is no return board).
 * Seats become plain "rides along" since everyone starts from the same place.
 */
export async function copyBoardFromEvent(fromEventId: string, toEventId: string) {
  const prevPeople = await db.select().from(schema.eventPerson).where(eq(schema.eventPerson.eventId, fromEventId));
  for (const p of prevPeople) {
    await db
      .insert(schema.eventPerson)
      .values({ eventId: toEventId, personId: p.personId, attending: p.attending })
      .onConflictDoUpdate({
        target: [schema.eventPerson.eventId, schema.eventPerson.personId],
        set: { attending: p.attending },
      });
  }

  const allCars = await db.select().from(schema.eventCar).where(eq(schema.eventCar.eventId, fromEventId));
  const leg: Leg = allCars.some((c) => c.leg === "back") ? "back" : "out";
  const cars = allCars.filter((c) => c.leg === leg);
  if (!cars.length) return;
  const seats = await db.select().from(schema.eventSeat).where(inArray(schema.eventSeat.eventCarId, cars.map((c) => c.id)));
  const bundles = await db
    .select()
    .from(schema.eventBundle)
    .where(and(eq(schema.eventBundle.eventId, fromEventId), eq(schema.eventBundle.leg, leg)));
  const attending = new Set(prevPeople.filter((p) => p.attending).map((p) => p.personId));

  const newCars = await db
    .insert(schema.eventCar)
    .values(
      cars.map((c) => ({
        eventId: toEventId,
        leg: "out" as const,
        carId: c.carId,
        driverId: c.driverId && attending.has(c.driverId) ? c.driverId : null,
        sort: c.sort,
      })),
    )
    .returning();
  const map = new Map(cars.map((c) => [c.id, newCars.find((n) => n.carId === c.carId)!.id]));
  const keptSeats = seats.filter((s) => attending.has(s.personId));
  if (keptSeats.length) {
    await db
      .insert(schema.eventSeat)
      .values(keptSeats.map((s) => ({ eventCarId: map.get(s.eventCarId)!, personId: s.personId, stop: "none" as const, sort: s.sort })));
  }
  if (bundles.length) {
    await db
      .insert(schema.eventBundle)
      .values(bundles.map((b) => ({ eventId: toEventId, leg: "out" as const, bundleId: b.bundleId, eventCarId: map.get(b.eventCarId)! })));
  }
  await mirrorReturnLeg(toEventId);
}
