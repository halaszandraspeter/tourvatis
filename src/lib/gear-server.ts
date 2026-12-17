import "server-only";
import { getSettings } from "./settings";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { eventMoves, loadTime, locFromRow, locToRow, locationAt, sameLoc, type Loc } from "./gear";
import { carriesGear, computeTimeline, type ComputedStep } from "./timeline";
import { buildContents } from "./gear-tree";

/** Which items sit in which containers. */
export async function gearContents() {
  const rows = await db
    .select({ containerId: schema.bundleContent.containerId, itemId: schema.bundleContent.itemId })
    .from(schema.bundleContent)
    .orderBy(asc(schema.bundleContent.sort));
  return buildContents(rows);
}

export async function bundleHomes(): Promise<Map<string, Loc>> {
  const rows = await db.select().from(schema.bundle);
  return new Map(
    rows.map((b) => [
      b.id,
      b.home === "person_home" && b.homePersonId ? { type: "person_home", personId: b.homePersonId } : { type: "practice_room" },
    ]),
  );
}

export async function allMoves() {
  const rows = await db.select().from(schema.bundleMove).orderBy(asc(schema.bundleMove.at));
  return rows.map((r) => ({ ...r, to: locFromRow(r) }));
}

/** move stepId → (bundleId → master carId) for an event. */
export async function moveAssignments(eventId: string) {
  const rows = await db
    .select({ stepId: schema.eventBundle.stepId, bundleId: schema.eventBundle.bundleId, carId: schema.eventCar.carId })
    .from(schema.eventBundle)
    .innerJoin(schema.eventCar, eq(schema.eventBundle.eventCarId, schema.eventCar.id))
    .where(eq(schema.eventBundle.eventId, eventId));
  const out = new Map<string, Map<string, string>>();
  for (const r of rows) {
    if (!r.carId) continue;
    if (!out.has(r.stepId)) out.set(r.stepId, new Map());
    out.get(r.stepId)!.set(r.bundleId, r.carId);
  }
  return out;
}

/**
 * Whether someone's thing kept at home comes to this event: as chosen on the card
 * ("Otthonról hozzák"), else when the gear list needs it (or a container holding a needed item),
 * or always without a gear list.
 */
export async function homeGearChoice(eventId: string) {
  const [needs, choices, contents] = await Promise.all([
    db.select({ bundleId: schema.eventNeed.bundleId }).from(schema.eventNeed).where(eq(schema.eventNeed.eventId, eventId)),
    db.select().from(schema.eventHomeGear).where(eq(schema.eventHomeGear.eventId, eventId)),
    gearContents(),
  ]);
  const needed = new Set(needs.map((n) => n.bundleId));
  const chosen = new Map(choices.map((c) => [c.bundleId, c.bring]));
  /** listOnly: on the event's gear list (or holds something on it); else also everything without a list */
  const byDefault = (id: string, opts: { listOnly?: boolean } = {}) =>
    (!opts.listOnly && !needed.size) || needed.has(id) || (contents.byContainer.get(id) ?? []).some((i) => needed.has(i));
  return { bring: (id: string) => chosen.get(id) ?? byDefault(id), byDefault, hasList: needed.size > 0, contents };
}

/**
 * Gyülekezés: each car carries the belongings its riders keep at home (they load them when they
 * get in). Kept as the gathering step's gear rows, rebuilt from the seats on every recompute.
 * With a gear list only listed things come along; things inside a container travel with it.
 */
export async function syncGatherHomeGear(eventId: string, steps: { id: string; moveType: string | null; skipReason: unknown }[]) {
  const gatherIds = steps.filter((s) => s.moveType === "gather").map((s) => s.id);
  if (!gatherIds.length) return;
  const [cars, seats, homeGear, { bring, contents }] = await Promise.all([
    db.select().from(schema.eventCar).where(inArray(schema.eventCar.stepId, gatherIds)),
    db
      .select({ eventCarId: schema.eventSeat.eventCarId, personId: schema.eventSeat.personId })
      .from(schema.eventSeat)
      .innerJoin(schema.eventCar, eq(schema.eventSeat.eventCarId, schema.eventCar.id))
      .where(inArray(schema.eventCar.stepId, gatherIds)),
    db
      .select({ id: schema.bundle.id, personId: schema.bundle.homePersonId })
      .from(schema.bundle)
      .where(eq(schema.bundle.home, "person_home")),
    homeGearChoice(eventId),
  ]);
  const rows: { eventId: string; stepId: string; bundleId: string; eventCarId: string }[] = [];
  for (const c of cars) {
    const riders = new Set([c.driverId, ...seats.filter((x) => x.eventCarId === c.id).map((x) => x.personId)].filter(Boolean) as string[]);
    for (const b of homeGear) {
      if (!b.personId || !riders.has(b.personId)) continue;
      if (contents.byItem.has(b.id)) continue; // travels inside its container
      if (bring(b.id)) rows.push({ eventId, stepId: c.stepId, bundleId: b.id, eventCarId: c.id });
    }
  }
  await db.delete(schema.eventBundle).where(inArray(schema.eventBundle.stepId, gatherIds));
  if (rows.length) await db.insert(schema.eventBundle).values(rows).onConflictDoNothing();
}

/** Replace the event's generated moves with ones matching its current timeline and boards. */
export async function regenerateEventMoves(event: { id: string; preloadStart: Date | null }, steps: ComputedStep[]) {
  const [byMove, home] = await Promise.all([moveAssignments(event.id), bundleHomes()]);
  const moves = eventMoves({ eventId: event.id, steps, preloadStart: event.preloadStart, byMove, home });
  await db.delete(schema.bundleMove).where(and(eq(schema.bundleMove.eventId, event.id), eq(schema.bundleMove.source, "event")));
  if (moves.length) {
    await db.insert(schema.bundleMove).values(
      moves.map((m) => ({ bundleId: m.bundleId, at: m.at, ...locToRow(m.to), source: "event" as const, eventId: event.id, note: m.note })),
    );
  }
}

/** Where every bundle will be when this event's packing starts (ignoring the event's own moves). */
export async function projectedLocations(eventId: string): Promise<{ at: Date | null; locs: Map<string, Loc> }> {
  const [[ev], steps, moves, homes, settings] = await Promise.all([
    db.select().from(schema.event).where(eq(schema.event.id, eventId)),
    db.select().from(schema.eventStep).where(eq(schema.eventStep.eventId, eventId)).orderBy(asc(schema.eventStep.sort)),
    allMoves(),
    bundleHomes(),
    getSettings(),
  ]);
  if (!ev) return { at: null, locs: new Map() };
  const timeline = computeTimeline(ev, steps, settings);
  const at = loadTime(timeline.steps, ev.preloadStart) ?? ev.showStart;
  const locs = new Map<string, Loc>();
  for (const [bundleId, home] of homes) {
    locs.set(bundleId, locationAt(bundleId, moves, home, at, { strict: true, excludeEventId: eventId }));
  }
  return { at, locs };
}

/**
 * Pre-fill for one vehicle on the first gear-carrying move: gear that is already in this car, or
 * that lives at the home of someone travelling in it, is put on the car (unless already assigned).
 */
export async function autoAssignForCar(eventId: string, eventCarId: string) {
  const [ec] = await db.select().from(schema.eventCar).where(eq(schema.eventCar.id, eventCarId));
  if (!ec?.carId) return [];
  const [steps, [ev], settings] = await Promise.all([
    db.select().from(schema.eventStep).where(eq(schema.eventStep.eventId, eventId)).orderBy(asc(schema.eventStep.sort)),
    db.select().from(schema.event).where(eq(schema.event.id, eventId)),
    getSettings(),
  ]);
  if (!ev) return [];
  const first = computeTimeline(ev, steps, settings).steps.find((s) => s.skipReason === null && carriesGear(s));
  if (!first || first.id !== ec.stepId) return [];
  const seats = await db.select({ personId: schema.eventSeat.personId }).from(schema.eventSeat).where(eq(schema.eventSeat.eventCarId, eventCarId));
  const riders = new Set([ec.driverId, ...seats.map((s) => s.personId)].filter(Boolean) as string[]);
  const [{ locs }, assigned, { bring, contents }] = await Promise.all([
    projectedLocations(eventId),
    db.select({ bundleId: schema.eventBundle.bundleId }).from(schema.eventBundle).where(eq(schema.eventBundle.stepId, ec.stepId)),
    homeGearChoice(eventId),
  ]);
  const taken = new Set(assigned.map((a) => a.bundleId));
  const add: string[] = [];
  for (const [bundleId, loc] of locs) {
    if (taken.has(bundleId)) continue;
    // Items inside a container travel with it; only one left in a car on its own is picked up here.
    if (contents.byItem.has(bundleId) && loc.type !== "car") continue;
    // From a rider's home: only what comes to this event (see homeGearChoice).
    if (sameLoc(loc, { type: "car", carId: ec.carId }) || (loc.type === "person_home" && riders.has(loc.personId) && bring(bundleId))) add.push(bundleId);
  }
  if (add.length) {
    await db
      .insert(schema.eventBundle)
      .values(add.map((bundleId) => ({ eventId, stepId: ec.stepId, bundleId, eventCarId })))
      .onConflictDoNothing();
  }
  return add;
}

/** Display names for locations. */
export async function locationNamer() {
  const [cars, people] = await Promise.all([
    db.select({ id: schema.car.id, plate: schema.car.plate }).from(schema.car),
    db.select({ id: schema.person.id, name: schema.person.name }).from(schema.person),
  ]);
  const plate = new Map(cars.map((c) => [c.id, c.plate]));
  const name = new Map(people.map((p) => [p.id, p.name]));
  return (l: Loc | null): string =>
    !l ? "ismeretlen"
    : l.type === "practice_room" ? "Próbaterem"
    : l.type === "car" ? (plate.get(l.carId) ?? "törölt autó")
    : `${name.get(l.personId) ?? "?"} otthona`;
}

/** Current location of the given bundles (now). */
export async function currentLocations(bundleIds?: string[]) {
  const [moves, homes, contents] = await Promise.all([allMoves(), bundleHomes(), gearContents()]);
  const now = new Date();
  const own = (id: string) => locationAt(id, moves, homes.get(id) ?? { type: "practice_room" }, now);
  const out = new Map<string, Loc>();
  for (const [id] of homes) {
    if (bundleIds && !bundleIds.includes(id)) continue;
    // An item inside a container is wherever the container is, unless it was moved on its own.
    const container = contents.byItem.get(id)?.[0];
    const movedAlone = moves.some((m) => m.bundleId === id && m.at <= now);
    out.set(id, container && !movedAlone ? own(container) : own(id));
  }
  return out;
}

