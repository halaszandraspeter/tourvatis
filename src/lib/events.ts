import "server-only";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Leg, SeatStop } from "@/db/schema";
import { outboundPlans, scheduleCar, type CarSchedule, type PersonPlan, type PlanCar } from "./carplan";
import { leaveAt, personalTarget } from "./personal";
import { loadPlanCars } from "./recompute";
import { getSettings } from "./settings";
import { computeTimeline } from "./timeline";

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
  bundles: { bundleId: string; name: string }[];
  schedule: CarSchedule;
  routeNote: string | null;
};
export type Board = {
  leg: Leg;
  cars: BoardCar[];
  poolPeople: { personId: string; name: string }[];
  poolBundles: { bundleId: string; name: string }[];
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
  const [steps, attendeeRows, settings, { cars, seats }, allCars, allBundles, eventBundles] = await Promise.all([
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
  ]);
  const timeline = computeTimeline(row.event, steps, { out: row.event.driveOutMin, back: row.event.driveBackMin });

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
          .map((b) => ({ bundleId: b.bundleId, name: bundleName.get(b.bundleId) ?? "?" })),
        schedule,
        routeNote: c.routeNote,
      };
    });
    const bundledHere = new Set(eventBundles.filter((b) => b.leg === leg).map((b) => b.bundleId));
    const usedCarIds = new Set(legCars.map((c) => c.carId));
    return {
      leg,
      cars: boardCars,
      poolPeople: attending.filter((a) => !placed.has(a.person.id)).map((a) => ({ personId: a.person.id, name: a.person.name })),
      poolBundles: allBundles.filter((b) => !bundledHere.has(b.id)).map((b) => ({ bundleId: b.id, name: b.name })),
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

  return { ...row, steps, timeline, attendees, settings, boards };
}

export type LoadedEvent = NonNullable<Awaited<ReturnType<typeof loadEvent>>>;
export type Attendee = LoadedEvent["attendees"][number];

/** An event counts as upcoming until 12 hours after its show starts. */
export function upcomingCutoff() {
  return new Date(Date.now() - 12 * 3600_000);
}
