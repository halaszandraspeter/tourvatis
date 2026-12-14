import "server-only";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Leg, SeatStop } from "@/db/schema";
import { outboundPlans, scheduleCar, type CarSchedule, type PersonPlan, type PlanCar } from "./carplan";
import { leaveAt, personalTarget } from "./personal";
import { loadPlanCars, startPoint } from "./recompute";
import { getSettings } from "./settings";
import { computeTimeline } from "./timeline";
import { locationNamer, projectedLocations } from "./gear-server";
import { sameLoc } from "./gear";

export type BoardSeat = { seatId: string; personId: string; name: string; stop: SeatStop; at: Date | null; address: string | null };
export type BoardCar = {
  eventCarId: string;
  carId: string;
  plate: string;
  model: string | null;
  seats: number;
  driver: { personId: string; name: string } | null;
  direct: boolean;
  passengers: BoardSeat[];
  /** hint: where it has to come from when that is not simply the practice room. warn: needs a move. */
  bundles: { bundleId: string; name: string; hint?: string | null; warn?: boolean }[];
  schedule: CarSchedule;
  routeNote: string | null;
};
export type Board = {
  leg: Leg;
  cars: BoardCar[];
  poolPeople: { personId: string; name: string }[];
  poolBundles: { bundleId: string; name: string; where?: string }[];
  /** Gear at the home of someone travelling on their own: they bring it. */
  broughtBy: { bundleId: string; name: string; personName: string }[];
  /** Move instructions for packing (outbound only). */
  instructions: string[];
  /** Where the outbound trip starts ("próbaterem", previous venue, hotel). */
  startLabel: string;
  availableCars: { carId: string; plate: string; ownerName: string }[];
};

/** Event + venue + steps + timeline + attendees with plans + car boards. */
export async function loadEvent(id: string) {
  const [row] = await db
    .select({ event: schema.event, venue: schema.venue })
    .from(schema.event)
    .leftJoin(schema.venue, eq(schema.event.venueId, schema.venue.id))
    .where(eq(schema.event.id, id));
  if (!row) return null;
  const [steps, attendeeRows, settings, { cars, seats }, allCars, allBundles, eventBundles, projected, nameLoc] = await Promise.all([
    db.select().from(schema.eventStep).where(eq(schema.eventStep.eventId, id)).orderBy(asc(schema.eventStep.sort)),
    db
      .select({ ep: schema.eventPerson, person: schema.person })
      .from(schema.eventPerson)
      .innerJoin(schema.person, eq(schema.eventPerson.personId, schema.person.id))
      .where(eq(schema.eventPerson.eventId, id))
      .orderBy(asc(schema.person.role), asc(schema.person.name)),
    getSettings(),
    loadPlanCars(id),
    db
      .select({ car: schema.car, ownerName: schema.person.name })
      .from(schema.car)
      .innerJoin(schema.person, eq(schema.car.ownerId, schema.person.id))
      .orderBy(asc(schema.car.plate)),
    db.select({ id: schema.bundle.id, name: schema.bundle.name }).from(schema.bundle).orderBy(asc(schema.bundle.name)),
    db.select().from(schema.eventBundle).where(eq(schema.eventBundle.eventId, id)),
    projectedLocations(id),
    locationNamer(),
  ]);
  const timeline = computeTimeline(row.event, steps, { out: row.event.driveOutMin, back: row.event.driveBackMin });
  const [start, previous, next] = await Promise.all([
    startPoint(row.event, settings),
    row.event.previousEventId
      ? db
          .select({ id: schema.event.id, title: schema.event.title, showStart: schema.event.showStart })
          .from(schema.event)
          .where(eq(schema.event.id, row.event.previousEventId))
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
    db
      .select({ id: schema.event.id, title: schema.event.title, showStart: schema.event.showStart })
      .from(schema.event)
      .where(eq(schema.event.previousEventId, id))
      .orderBy(asc(schema.event.showStart)),
  ]);
  /** Where the outbound trip starts, for display ("próbaterem", a venue name, a hotel address). */
  const startLabel = start.mode === "practice_room" ? "próbaterem" : start.label;

  const byPerson = new Map(attendeeRows.map((a) => [a.person.id, a]));
  const nameOf = (pid: string) => byPerson.get(pid)?.person.name ?? "?";
  const addressOf = (pid: string) => {
    const a = byPerson.get(pid);
    return a ? (a.ep.originAddress ?? a.person.address) : null;
  };
  const planCars: PlanCar[] = cars.map((c) => ({
    id: c.id,
    leg: c.leg,
    driverId: c.driverId,
    direct: Boolean(c.driverId && byPerson.get(c.driverId)?.ep.goesDirect),
    segAMin: c.segAMin,
    segBMin: c.segBMin,
    seats: seats.filter((s) => s.eventCarId === c.id).map((s) => ({ personId: s.personId, stop: s.stop, offsetMin: s.offsetMin })),
  }));
  const plans = outboundPlans(planCars, timeline.steps, settings.arrivalBufferMin);
  const carInfo = new Map(allCars.map((c) => [c.car.id, c]));
  const bundleName = new Map(allBundles.map((b) => [b.id, b.name]));
  const attending = attendeeRows.filter((a) => a.ep.attending);

  const buildBoard = (leg: Leg): Board => {
    const legCars = cars.filter((c) => c.leg === leg);
    const instructions: string[] = [];
    const placed = new Set<string>();
    const boardCars: BoardCar[] = legCars.map((c) => {
      const info = carInfo.get(c.carId)!;
      const plan = planCars.find((p) => p.id === c.id)!;
      const schedule = scheduleCar(plan, timeline.steps, settings.arrivalBufferMin);
      if (c.driverId) placed.add(c.driverId);
      const passengers = seats
        .filter((s) => s.eventCarId === c.id)
        .map((s) => {
          placed.add(s.personId);
          return {
            seatId: s.id,
            personId: s.personId,
            name: nameOf(s.personId),
            stop: s.stop,
            at: schedule.stops.find((x) => x.personId === s.personId)?.at ?? null,
            address: addressOf(s.personId),
          };
        });
      return {
        eventCarId: c.id,
        carId: c.carId,
        plate: info.car.plate,
        model: info.car.model,
        seats: info.car.seats,
        driver: c.driverId ? { personId: c.driverId, name: nameOf(c.driverId) } : null,
        direct: plan.direct,
        passengers,
        bundles: eventBundles
          .filter((b) => b.eventCarId === c.id)
          .map((b) => {
            const name = bundleName.get(b.bundleId) ?? "?";
            if (leg !== "out") return { bundleId: b.bundleId, name };
            const loc = projected.locs.get(b.bundleId);
            const riders = new Set([c.driverId, ...seats.filter((s) => s.eventCarId === c.id).map((s) => s.personId)]);
            if (!loc || loc.type === "practice_room" || sameLoc(loc, { type: "car", carId: c.carId })) {
              return { bundleId: b.bundleId, name, hint: loc?.type === "car" ? "már az autóban" : null };
            }
            if (loc.type === "person_home" && riders.has(loc.personId)) {
              return { bundleId: b.bundleId, name, hint: `${nameOf(loc.personId)} hozza` };
            }
            instructions.push(`${name}: ${nameLoc(loc)} → ${info.car.plate}`);
            return { bundleId: b.bundleId, name, hint: `innen: ${nameLoc(loc)}`, warn: true };
          })
          // Same order on both legs, whatever order they were put in.
          .sort((x, y) => x.name.localeCompare(y.name, "hu")),
        schedule,
        routeNote: c.routeNote,
      };
    });
    const bundledHere = new Set(eventBundles.filter((b) => b.leg === leg).map((b) => b.bundleId));
    const usedCarIds = new Set(legCars.map((c) => c.carId));
    const unbundled = allBundles.filter((b) => !bundledHere.has(b.id));
    // Someone attending but not in a car brings the gear that lives at their home.
    const selfTravellers = new Set(attending.filter((a) => !placed.has(a.person.id)).map((a) => a.person.id));
    const broughtBy = unbundled.flatMap((b) => {
      const loc = projected.locs.get(b.id);
      return loc?.type === "person_home" && selfTravellers.has(loc.personId)
        ? [{ bundleId: b.id, name: b.name, personName: nameOf(loc.personId) }]
        : [];
    });
    const brought = new Set(broughtBy.map((b) => b.bundleId));
    return {
      leg,
      cars: boardCars,
      poolPeople: attending.filter((a) => !placed.has(a.person.id)).map((a) => ({ personId: a.person.id, name: a.person.name })),
      poolBundles: unbundled
        .filter((b) => !brought.has(b.id))
        .map((b) => ({ bundleId: b.id, name: b.name, where: leg === "out" ? nameLoc(projected.locs.get(b.id) ?? null) : undefined })),
      broughtBy: leg === "out" ? broughtBy : [],
      instructions,
      startLabel,
      availableCars: allCars
        .filter((c) => !usedCarIds.has(c.car.id))
        .map((c) => ({ carId: c.car.id, plate: c.car.plate, ownerName: c.ownerName })),
    };
  };
  const boards = { out: buildBoard("out"), back: buildBoard("back") };

  const attendees = attendeeRows.map(({ ep, person }) => {
    const plan: PersonPlan = (ep.attending && plans.get(person.id)) || { kind: "self" };
    const selfTravel = plan.kind === "self" || plan.kind === "passenger";
    const target = ep.attending ? personalTarget(timeline.steps, ep.goesDirect) : null;
    const car = plan.kind !== "self" ? boards.out.cars.find((c) => c.eventCarId === plan.carId) ?? null : null;
    return {
      ep,
      person,
      mode: ep.travelMode ?? person.travelMode,
      origin: ep.originAddress ?? person.address,
      target,
      plan,
      car: car ? { plate: car.plate, model: car.model, driverName: car.driver?.name ?? null } : null,
      /** When this person has to leave / be ready, whatever the reason. */
      leaveAt:
        !ep.attending ? null
        : plan.kind === "driver" ? plan.leaveAt
        : plan.kind === "pickup" ? plan.readyAt
        : selfTravel && target ? leaveAt(target, ep.travelMin, settings.arrivalBufferMin)
        : null,
    };
  });

  return { ...row, steps, timeline, attendees, settings, boards, start, startLabel, previous, next };
}

export type LoadedEvent = NonNullable<Awaited<ReturnType<typeof loadEvent>>>;
export type Attendee = LoadedEvent["attendees"][number];

/** An event counts as upcoming until 12 hours after its show starts. */
export function upcomingCutoff() {
  return new Date(Date.now() - 12 * 3600_000);
}
