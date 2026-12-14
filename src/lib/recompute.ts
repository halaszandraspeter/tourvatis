import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { bandDriveMinutes, outboundPlans, type PlanCar } from "./carplan";
import { arriveBy, personalTarget } from "./personal";
import { computeRoute, routingEnabled, type LatLng, type RouteRequest, type RouteResult } from "./routes";
import { getSettings } from "./settings";
import { computeTimeline, type ComputedStep } from "./timeline";
import { regenerateEventMoves } from "./gear-server";

const coords = (lat: number | null | undefined, lng: number | null | undefined): LatLng | null =>
  lat != null && lng != null ? { lat, lng } : null;

async function safe(fn: () => Promise<RouteResult>): Promise<{ value: RouteResult; error?: string }> {
  try {
    return { value: await fn() };
  } catch (e) {
    console.error(e);
    return { value: null, error: e instanceof Error ? e.message : String(e) };
  }
}

const startOf = (steps: ComputedStep[], kind: string) =>
  steps.find((s) => s.kind === kind && s.skipReason === null)?.start ?? null;

export type StartPoint = { mode: "practice_room" | "previous_event" | "custom"; label: string; address: string | null; pos: LatLng | null };

/** Where the outbound trip starts: the practice room, the previous event's venue, or a custom address. */
export async function startPoint(
  event: Pick<typeof schema.event.$inferSelect, "startMode" | "previousEventId" | "startAddress" | "startLat" | "startLng">,
  settings: { practiceRoomAddress: string | null; practiceRoomLat: number | null; practiceRoomLng: number | null },
): Promise<StartPoint> {
  if (event.startMode === "custom") {
    return { mode: "custom", label: event.startAddress ?? "egyéni cím", address: event.startAddress, pos: coords(event.startLat, event.startLng) };
  }
  if (event.startMode === "previous_event" && event.previousEventId) {
    const [prev] = await db
      .select({ name: schema.venue.name, address: schema.venue.address, lat: schema.venue.lat, lng: schema.venue.lng })
      .from(schema.event)
      .leftJoin(schema.venue, eq(schema.event.venueId, schema.venue.id))
      .where(eq(schema.event.id, event.previousEventId));
    return { mode: "previous_event", label: prev?.name ?? "előző helyszín", address: prev?.address ?? null, pos: coords(prev?.lat, prev?.lng) };
  }
  return {
    mode: "practice_room",
    label: "próbaterem",
    address: settings.practiceRoomAddress,
    pos: coords(settings.practiceRoomLat, settings.practiceRoomLng),
  };
}

/** Load cars + seats of an event as PlanCars (with the DB ids needed to store results). */
export async function loadPlanCars(eventId: string) {
  const cars = await db
    .select()
    .from(schema.eventCar)
    .where(eq(schema.eventCar.eventId, eventId))
    .orderBy(asc(schema.eventCar.sort));
  const seats = cars.length
    ? await db
        .select()
        .from(schema.eventSeat)
        .where(inArray(schema.eventSeat.eventCarId, cars.map((c) => c.id)))
        .orderBy(asc(schema.eventSeat.sort))
    : [];
  return { cars, seats };
}

/**
 * Recompute and store everything travel-related for an event:
 * 1. each car's route segments (through its pickups, order optimized by Google),
 * 2. the band drive steps (= longest car route, never shorter than practice room ⇄ venue),
 * 3. personal travel for people who are neither driving nor being picked up.
 * Departure times come from the current timeline, so traffic is predicted for the right time of day.
 */
export async function recomputeEvent(eventId: string, opts: { force?: boolean } = {}) {
  const [row] = await db
    .select({ event: schema.event, venue: schema.venue })
    .from(schema.event)
    .leftJoin(schema.venue, eq(schema.event.venueId, schema.venue.id))
    .where(eq(schema.event.id, eventId));
  if (!row) return;
  const { event, venue } = row;
  const [steps, settings, attendees, { cars, seats }] = await Promise.all([
    db.select().from(schema.eventStep).where(eq(schema.eventStep.eventId, eventId)).orderBy(asc(schema.eventStep.sort)),
    getSettings(),
    db
      .select({ ep: schema.eventPerson, person: schema.person })
      .from(schema.eventPerson)
      .innerJoin(schema.person, eq(schema.eventPerson.personId, schema.person.id))
      .where(eq(schema.eventPerson.eventId, eventId)),
    loadPlanCars(eventId),
  ]);

  const practice = coords(settings.practiceRoomLat, settings.practiceRoomLng);
  const start = await startPoint(event, settings);
  const chained = start.mode !== "practice_room";
  /** Outbound origin of the band (practice room unless chained). */
  const startPos = start.pos;
  const venuePos = coords(venue?.lat, venue?.lng);
  const byPerson = new Map(attendees.map((a) => [a.person.id, a]));
  const originOf = (personId: string | null): LatLng | null => {
    if (!personId) return null;
    const a = byPerson.get(personId);
    if (!a) return null;
    return coords(a.ep.originLat, a.ep.originLng) ?? coords(a.person.lat, a.person.lng);
  };
  /** Chained days: drivers start where the band is, unless their start address is overridden. */
  const driverOriginOf = (personId: string | null): LatLng | null => {
    if (!chained || !personId) return originOf(personId);
    const a = byPerson.get(personId);
    return (a && coords(a.ep.originLat, a.ep.originLng)) ?? startPos;
  };
  const isDirect = (personId: string | null) => Boolean(personId && byPerson.get(personId)?.ep.goesDirect);

  const notes: string[] = [];
  if (!routingEnabled()) notes.push("Nincs Google API kulcs, a menetidők a sablon becslései.");
  else {
    if (!practice) notes.push("A próbaterem címének nincs koordinátája (Beállítások).");
    if (chained && !startPos) notes.push(start.mode === "custom" ? "Az indulási címnek nincs koordinátája." : "Az előző esemény helyszínének nincs koordinátája.");
    if (!venue) notes.push("Nincs helyszín megadva.");
    else if (!venuePos) notes.push("A helyszín címének nincs koordinátája.");
  }
  const route = (r: RouteRequest) => safe(() => computeRoute(r, opts));

  // Timeline with what we know so far: departure times for the route queries.
  const first = computeTimeline(event, steps, { out: event.driveOutMin, back: event.driveBackMin }).steps;
  const meetTarget = personalTarget(first, false);
  const directTarget = personalTarget(first, true);

  // 1) Baseline band drives.
  let baseOut: number | null = null;
  let baseBack: number | null = null;
  if (routingEnabled() && startPos && venuePos) {
    const [o, b] = await Promise.all([
      route({ origin: startPos, destination: venuePos, mode: "DRIVE", departAt: startOf(first, "drive_out") }),
      event.endMode === "return" && practice
        ? route({ origin: venuePos, destination: practice, mode: "DRIVE", departAt: startOf(first, "drive_back") })
        : Promise.resolve({ value: null } as { value: RouteResult; error?: string }),
    ]);
    baseOut = o.value?.minutes ?? null;
    baseBack = b.value?.minutes ?? null;
    if (o.error || b.error) notes.push(`Útvonal hiba: ${o.error ?? b.error}`);
    else if (!o.value) notes.push("Nem található autós útvonal a helyszínre.");
  }

  // 2) Car segments.
  const carNotes: string[] = [];
  const planCars: PlanCar[] = [];
  await Promise.all(
    cars.map(async (c) => {
      const carSeats = seats.filter((s) => s.eventCarId === c.id);
      const direct = isDirect(c.driverId);
      const driverOrigin = c.leg === "out" ? driverOriginOf(c.driverId) : originOf(c.driverId);
      const homeSeats = carSeats.filter((s) => s.stop === "home" || (direct && s.stop !== "none"));
      const enrouteSeats = direct ? [] : carSeats.filter((s) => s.stop === "enroute");
      const offsets = new Map<string, number | null>();
      let segAMin: number | null = null;
      let segBMin: number | null = null;
      let note: string | null = null;

      const unlocated = new Set<string>();
      const run = async (
        all: typeof carSeats,
        origin: LatLng | null,
        destination: LatLng | null,
        departAt: Date | null,
      ): Promise<number | null> => {
        if (!routingEnabled() || !origin || !destination) return null;
        // A stop without coordinates must not break the whole car: route around it,
        // only that person's time stays unknown (named in the car's note).
        const list = all.filter((s) => {
          const ok = originOf(s.personId) != null;
          if (!ok) unlocated.add(s.personId);
          return ok;
        });
        const wps = list.map((s) => originOf(s.personId)!);
        const r = await route({ origin, destination, waypoints: wps, mode: "DRIVE", departAt, optimizeOrder: true });
        if (r.error) note = `Útvonal hiba: ${r.error}`;
        if (!r.value) return null;
        list.forEach((s, i) => offsets.set(s.id, r.value!.waypointOffsets[i] ?? null));
        // Store Google's visiting order as the seat order.
        r.value.order.forEach((wpIndex, visit) => {
          const seat = list[wpIndex];
          if (seat) seat.sort = visit;
        });
        return r.value.minutes;
      };

      if (c.leg === "out") {
        if (direct) {
          const arrive = directTarget ? arriveBy(directTarget, settings.arrivalBufferMin) : null;
          const guess = c.segAMin ?? 60;
          segAMin = await run(homeSeats, driverOrigin, venuePos, arrive && new Date(arrive.getTime() - guess * 60_000));
        } else {
          const arrive = meetTarget ? arriveBy(meetTarget, settings.arrivalBufferMin) : null;
          const guess = c.segAMin ?? 30;
          [segAMin, segBMin] = await Promise.all([
            run(homeSeats, driverOrigin, startPos, arrive && new Date(arrive.getTime() - guess * 60_000)),
            enrouteSeats.length ? run(enrouteSeats, startPos, venuePos, startOf(first, "drive_out")) : Promise.resolve(null),
          ]);
        }
      } else if (event.endMode === "return") {
        if (direct) {
          segAMin = await run(homeSeats, venuePos, driverOrigin, startOf(first, "drive_back"));
        } else {
          const finish = startOf(first, "finish");
          [segBMin, segAMin] = await Promise.all([
            enrouteSeats.length ? run(enrouteSeats, venuePos, practice, startOf(first, "drive_back")) : Promise.resolve(null),
            run(homeSeats, practice, driverOrigin, finish),
          ]);
        }
      }
      if (unlocated.size && !note) {
        const names = [...unlocated].map((id) => byPerson.get(id)?.person.name ?? "?").join(", ");
        note = `${names}: a címnek nincs koordinátája (válaszd ki a címet a javaslatok közül), ezért az ő felvételi ideje nem számolható.`;
      }
      if (!c.driverId) note = "Nincs sofőr.";
      else if (!driverOrigin && routingEnabled()) note ??= "A sofőrnek nincs címe koordinátával.";
      if (note) carNotes.push(note);

      await Promise.all([
        db.update(schema.eventCar).set({ segAMin, segBMin, routeNote: note }).where(eq(schema.eventCar.id, c.id)),
        ...carSeats.map((s) =>
          db.update(schema.eventSeat).set({ offsetMin: offsets.get(s.id) ?? null, sort: s.sort }).where(eq(schema.eventSeat.id, s.id)),
        ),
      ]);
      planCars.push({
        id: c.id,
        leg: c.leg,
        driverId: c.driverId,
        direct,
        segAMin,
        segBMin,
        seats: carSeats.map((s) => ({ personId: s.personId, stop: s.stop, offsetMin: offsets.get(s.id) ?? null })),
      });
    }),
  );

  const driveOutMin = bandDriveMinutes(baseOut, planCars, "out");
  const driveBackMin = event.endMode === "return" ? bandDriveMinutes(baseBack, planCars, "back") : null;
  await db
    .update(schema.event)
    .set({ driveOutMin, driveBackMin, routesComputedAt: new Date(), routesNote: notes.length ? notes.join(" ") : null })
    .where(eq(schema.event.id, eventId));

  // 3) Personal travel on the updated timeline, only for people travelling on their own.
  const timeline = computeTimeline(event, steps, { out: driveOutMin, back: driveBackMin }).steps;
  // 4) Gear moves implied by this event (at the final times).
  await regenerateEventMoves(event, timeline);
  const plans = outboundPlans(planCars, timeline, settings.arrivalBufferMin);
  await Promise.all(
    attendees.map(async ({ ep, person }) => {
      const plan = plans.get(person.id);
      let travelMin: number | null = null;
      let travelNote: string | null = null;
      if (!ep.attending) {
        /* nothing to compute */
      } else if (plan && plan.kind !== "passenger") {
        travelNote = null; // timing comes from the car
      } else {
        const override = coords(ep.originLat, ep.originLng);
        const origin = override ?? coords(person.lat, person.lng);
        const mode = ep.travelMode ?? person.travelMode;
        const target = personalTarget(timeline, ep.goesDirect);
        const destination = ep.goesDirect ? venuePos : startPos;
        if (chained && !ep.goesDirect && !override) {
          travelMin = 0; // already together at the start point (hotel / previous venue)
        } else if (!routingEnabled()) travelNote = "Nincs Google API kulcs.";
        else if (!origin) travelNote = ep.originAddress ? "Az indulási címnek nincs koordinátája." : "Nincs lakcím koordinátával.";
        else if (!destination) travelNote = ep.goesDirect ? "A helyszínnek nincs koordinátája." : `A kezdőpontnak (${start.label}) nincs koordinátája.`;
        else if (!target) travelNote = "Nincs megfelelő lépés a menetrendben.";
        else {
          const by = arriveBy(target, settings.arrivalBufferMin);
          const guess = ep.travelMin ?? 30;
          const r = await route({
            origin,
            destination,
            mode,
            arriveBy: mode === "TRANSIT" ? by : null,
            departAt: mode === "TRANSIT" ? null : new Date(by.getTime() - guess * 60_000),
          });
          travelMin = r.value?.minutes ?? null;
          if (r.error) travelNote = `Útvonal hiba: ${r.error}`;
          else if (!r.value) travelNote = "Nem található útvonal ezzel a közlekedési móddal.";
        }
      }
      await db.update(schema.eventPerson).set({ travelMin, travelNote }).where(eq(schema.eventPerson.id, ep.id));
    }),
  );
}

/** Add all active members to an event (used on creation). */
export async function addDefaultAttendees(eventId: string) {
  const members = await db
    .select({ id: schema.person.id })
    .from(schema.person)
    .where(and(eq(schema.person.role, "member"), eq(schema.person.active, true)));
  if (members.length) {
    await db
      .insert(schema.eventPerson)
      .values(members.map((m) => ({ eventId, personId: m.id })))
      .onConflictDoNothing();
  }
}
