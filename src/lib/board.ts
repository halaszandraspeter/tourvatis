import "server-only";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { carriesGear, moveType } from "./timeline";
import { directSide, moveStatus } from "./moves";

type StepRow = typeof schema.eventStep.$inferSelect;

/** A person is in at most one vehicle per move: take them out of every role in that move. */
export async function removePersonFromMove(stepId: string, personId: string) {
  const ids = (await db.select({ id: schema.eventCar.id }).from(schema.eventCar).where(eq(schema.eventCar.stepId, stepId))).map((r) => r.id);
  if (!ids.length) return;
  await Promise.all([
    db.delete(schema.eventSeat).where(and(inArray(schema.eventSeat.eventCarId, ids), eq(schema.eventSeat.personId, personId))),
    db
      .update(schema.eventCar)
      .set({ driverId: null })
      .where(and(inArray(schema.eventCar.id, ids), eq(schema.eventCar.driverId, personId))),
  ]);
}

/**
 * The first person in a car's list drives: a car left without a driver (its driver taken out or
 * moved) gets its first passenger as driver.
 */
export async function fillEmptyDrivers(stepId: string) {
  const empty = await db
    .select({ id: schema.eventCar.id })
    .from(schema.eventCar)
    .where(and(eq(schema.eventCar.stepId, stepId), isNull(schema.eventCar.driverId)));
  for (const c of empty) {
    const [first] = await db.select().from(schema.eventSeat).where(eq(schema.eventSeat.eventCarId, c.id)).orderBy(asc(schema.eventSeat.sort)).limit(1);
    if (!first) continue;
    await db.delete(schema.eventSeat).where(eq(schema.eventSeat.id, first.id));
    await db.update(schema.eventCar).set({ driverId: first.personId }).where(eq(schema.eventCar.id, c.id));
  }
}

/** Take someone out of every vehicle of an event (e.g. they are not coming). */
export async function removePersonFromEvent(eventId: string, personId: string) {
  const steps = await db.select({ id: schema.eventStep.id }).from(schema.eventStep).where(eq(schema.eventStep.eventId, eventId));
  await Promise.all(steps.map((s) => removePersonFromMove(s.id, personId)));
}

/**
 * The move a move is first filled from: the latest earlier move going the opposite way
 * (venue → practice room copies practice room → venue, going home copies getting there).
 */
export function sourceMove<T extends Pick<StepRow, "id" | "kind" | "moveFrom" | "moveTo">>(steps: T[], stepId: string): T | null {
  const i = steps.findIndex((s) => s.id === stepId);
  const m = steps[i];
  if (!m || m.kind !== "move") return null;
  for (let j = i - 1; j >= 0; j--) {
    const s = steps[j];
    if (s.kind === "move" && s.moveFrom === m.moveTo && s.moveTo === m.moveFrom) return s;
  }
  return null;
}

/** Replace a move's vehicles, riders and gear with a copy of another move's (stops in reverse order). */
export async function copyMove(eventId: string, from: StepRow, to: StepRow) {
  await db.delete(schema.eventCar).where(eq(schema.eventCar.stepId, to.id));
  const cars = await db.select().from(schema.eventCar).where(eq(schema.eventCar.stepId, from.id)).orderBy(asc(schema.eventCar.sort));
  if (!cars.length) return;
  const [seats, bundles] = await Promise.all([
    db.select().from(schema.eventSeat).where(inArray(schema.eventSeat.eventCarId, cars.map((c) => c.id))),
    carriesGear(from) && carriesGear(to) ? db.select().from(schema.eventBundle).where(eq(schema.eventBundle.stepId, from.id)) : Promise.resolve([]),
  ]);
  const created = await db
    .insert(schema.eventCar)
    .values(cars.map((c) => ({ eventId, stepId: to.id, carId: c.carId, driverId: c.driverId, ownWay: c.ownWay, sort: c.sort })))
    .returning();
  const map = new Map(cars.map((c, i) => [c.id, created[i].id]));
  const sameKind = (moveType(from) === "band") === (moveType(to) === "band");
  await Promise.all([
    seats.length
      ? db.insert(schema.eventSeat).values(
          seats.map((s) => ({
            eventCarId: map.get(s.eventCarId)!,
            personId: s.personId,
            stop: sameKind ? s.stop : ("none" as const),
            // Picked up first on the way there = dropped off last on the way back.
            sort: 1000 - s.sort,
          })),
        )
      : null,
    bundles.length
      ? db.insert(schema.eventBundle).values(bundles.map((b) => ({ eventId, stepId: to.id, bundleId: b.bundleId, eventCarId: map.get(b.eventCarId)! })))
      : null,
  ]);
}

/**
 * Moves nobody has opened or edited yet follow the move they are copied from.
 * Called after every board change.
 */
export async function syncMirrors(eventId: string) {
  const [steps, people] = await Promise.all([
    db.select().from(schema.eventStep).where(eq(schema.eventStep.eventId, eventId)).orderBy(asc(schema.eventStep.sort)),
    db.select().from(schema.eventPerson).where(eq(schema.eventPerson.eventId, eventId)),
  ]);
  for (const s of steps) {
    if (s.kind !== "move" || s.manifestOwn) continue;
    const src = sourceMove(steps, s.id);
    if (!src) continue;
    // Two changes at the same moment can race here; the next recompute copies again, so a
    // clash must not fail the change that triggered it.
    try {
      await copyMove(eventId, src, s);
      const here = { id: s.id, moveType: moveType(s) };
      const there = (x: typeof s) => directSide({ id: x.id, moveType: moveType(x) }, steps) === "there";
      // An own way on the move it copies is one here too, backwards (walked to the gathering →
      // walks home from the practice room), unless they chose one home already.
      if (there(src) && !there(s)) {
        for (const p of people.filter((x) => x.thereStepId === src.id && !x.backStepId)) {
          await db.update(schema.eventPerson).set({ backStepId: s.id }).where(eq(schema.eventPerson.id, p.id));
          p.backStepId = s.id;
        }
      }
      // Whoever isn't with the team here is off its cars; an own car is only one on its driver's own way.
      for (const p of people) {
        const status = moveStatus(here, steps, p);
        if (status === "away") {
          // Their own car isn't here either (whoever drove it); its riders are left unplaced.
          const theirs = await db
            .select({ id: schema.eventCar.id })
            .from(schema.eventCar)
            .innerJoin(schema.car, eq(schema.eventCar.carId, schema.car.id))
            .where(and(eq(schema.eventCar.stepId, s.id), eq(schema.car.ownerId, p.personId)));
          if (theirs.length) await db.delete(schema.eventCar).where(inArray(schema.eventCar.id, theirs.map((c) => c.id)));
          await db.delete(schema.eventCar).where(and(eq(schema.eventCar.stepId, s.id), eq(schema.eventCar.driverId, p.personId), eq(schema.eventCar.ownWay, true)));
          await removePersonFromMove(s.id, p.personId);
        } else if (status === "own") {
          // Their own way here, not in the team's cars (their own car is the one exception).
          const [mine] = await db
            .select({ id: schema.eventCar.id })
            .from(schema.eventCar)
            .where(and(eq(schema.eventCar.stepId, s.id), eq(schema.eventCar.driverId, p.personId), eq(schema.eventCar.ownWay, true)));
          if (!mine) await removePersonFromMove(s.id, p.personId);
        } else if (status === "team") {
          await db
            .update(schema.eventCar)
            .set({ ownWay: false })
            .where(and(eq(schema.eventCar.stepId, s.id), eq(schema.eventCar.driverId, p.personId), eq(schema.eventCar.ownWay, true)));
        }
      }
      await fillEmptyDrivers(s.id);
    } catch (e) {
      console.warn(`syncMirrors: copy into ${s.id} failed, retried on the next change`, e);
    }
  }
}

/**
 * Chained gigs: start a new event with the people, cars, riders and gear the previous event
 * ended with (its last band move that has cars) on the new event's first band move.
 */
export async function copyBoardFromEvent(fromEventId: string, toEventId: string) {
  const prevPeople = await db.select().from(schema.eventPerson).where(eq(schema.eventPerson.eventId, fromEventId));
  for (const p of prevPeople) {
    await db
      .insert(schema.eventPerson)
      .values({ eventId: toEventId, personId: p.personId, attending: p.attending })
      .onConflictDoUpdate({ target: [schema.eventPerson.eventId, schema.eventPerson.personId], set: { attending: p.attending } });
  }
  const [fromSteps, toSteps] = await Promise.all([
    db.select().from(schema.eventStep).where(eq(schema.eventStep.eventId, fromEventId)).orderBy(asc(schema.eventStep.sort)),
    db.select().from(schema.eventStep).where(eq(schema.eventStep.eventId, toEventId)).orderBy(asc(schema.eventStep.sort)),
  ]);
  const target = toSteps.find((s) => moveType(s) === "band");
  if (!target) return;
  const withCars = new Set(
    (await db.select({ stepId: schema.eventCar.stepId }).from(schema.eventCar).where(eq(schema.eventCar.eventId, fromEventId))).map((r) => r.stepId),
  );
  // On a "continue" day the trip back is skipped, so this is the last trip that happened.
  const source = fromSteps.find((s) => moveType(s) === "band" && s.moveTo === "venue" && withCars.has(s.id));
  if (!source) return;
  await copyMove(toEventId, source, target);
  // A new day: everyone starts with the team.
  await db.update(schema.eventCar).set({ ownWay: false }).where(eq(schema.eventCar.stepId, target.id));
  // Everyone starts from the same place: plain "rides along"; people not coming are left out.
  const attending = new Set(prevPeople.filter((p) => p.attending).map((p) => p.personId));
  const cars = await db.select().from(schema.eventCar).where(eq(schema.eventCar.stepId, target.id));
  if (cars.length) {
    const ids = cars.map((c) => c.id);
    const seats = await db.select().from(schema.eventSeat).where(inArray(schema.eventSeat.eventCarId, ids));
    await Promise.all([
      db.update(schema.eventSeat).set({ stop: "none" }).where(inArray(schema.eventSeat.eventCarId, ids)),
      ...seats.filter((s) => !attending.has(s.personId)).map((s) => db.delete(schema.eventSeat).where(eq(schema.eventSeat.id, s.id))),
      ...cars
        .filter((c) => c.driverId && !attending.has(c.driverId))
        .map((c) => db.update(schema.eventCar).set({ driverId: null }).where(eq(schema.eventCar.id, c.id))),
    ]);
  }
  await db.update(schema.eventStep).set({ manifestOwn: true }).where(eq(schema.eventStep.id, target.id));
  await syncMirrors(toEventId);
}
