import "server-only";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { bandMoveMinutes, directSide, gatherDeadline, ownDeadline, ownWaysOf, statusFinder, type PlanVehicle } from "./moves";
import { computeRoute, routingEnabled, type LatLng, type RouteRequest, type RouteResult } from "./routes";
import { getSettings } from "./settings";
import { activeSteps, computeTimeline, type ComputedStep, type MovePlace } from "./timeline";
import { regenerateEventMoves, syncGatherHomeGear } from "./gear-server";
import { syncMirrors } from "./board";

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

export type StartPoint = { mode: "practice_room" | "previous_event" | "custom"; label: string; address: string | null; pos: LatLng | null };

/** Where the day starts: the practice room, the previous event's venue, or a custom address. */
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
  return { mode: "practice_room", label: "próbaterem", address: settings.practiceRoomAddress, pos: coords(settings.practiceRoomLat, settings.practiceRoomLng) };
}

/** Vehicles + riders of an event as PlanVehicles. */
export async function loadVehicles(eventId: string) {
  const cars = await db.select().from(schema.eventCar).where(eq(schema.eventCar.eventId, eventId)).orderBy(asc(schema.eventCar.sort));
  const seats = cars.length
    ? await db
        .select()
        .from(schema.eventSeat)
        .where(inArray(schema.eventSeat.eventCarId, cars.map((c) => c.id)))
        .orderBy(asc(schema.eventSeat.sort))
    : [];
  const vehicles: PlanVehicle[] = cars.map((c) => ({
    id: c.id,
    stepId: c.stepId,
    carId: c.carId,
    driverId: c.driverId,
    routeMin: c.routeMin,
    ownWay: c.ownWay,
    seats: seats.filter((s) => s.eventCarId === c.id).map((s) => ({ personId: s.personId, stop: s.stop, offsetMin: s.offsetMin })),
  }));
  return { cars, seats, vehicles };
}

/**
 * Recompute and store everything travel-related for an event, move by move:
 * 1. band moves: each car's route through its en-route stops; the move takes the longest
 *    (never shorter than the plain route),
 * 2. getting there / going home: each car's route through the riders' homes, and the own
 *    travel time of everyone not in a car (public transport checked for that hour).
 * Departure times come from the timeline, so traffic and timetables are for the right time of day.
 */
export async function recomputeEvent(eventId: string, opts: { force?: boolean; routes?: boolean } = {}) {
  await syncMirrors(eventId);
  if (opts.routes === false) {
    // Only gear changed: no travel time can change, so no route is asked for.
    const [ev] = await db.select().from(schema.event).where(eq(schema.event.id, eventId));
    if (!ev) return;
    const [stepRows, cfg] = await Promise.all([
      db.select().from(schema.eventStep).where(eq(schema.eventStep.eventId, eventId)).orderBy(asc(schema.eventStep.sort)),
      getSettings(),
    ]);
    const tl = computeTimeline(ev, stepRows, cfg).steps;
    await syncGatherHomeGear(eventId, tl);
    await regenerateEventMoves(ev, tl);
    return;
  }
  const [row] = await db
    .select({ event: schema.event, venue: schema.venue })
    .from(schema.event)
    .leftJoin(schema.venue, eq(schema.event.venueId, schema.venue.id))
    .where(eq(schema.event.id, eventId));
  if (!row) return;
  const { event, venue } = row;
  const [steps, settings, attendees, { cars, seats, vehicles }] = await Promise.all([
    db.select().from(schema.eventStep).where(eq(schema.eventStep.eventId, eventId)).orderBy(asc(schema.eventStep.sort)),
    getSettings(),
    db
      .select({ ep: schema.eventPerson, person: schema.person })
      .from(schema.eventPerson)
      .innerJoin(schema.person, eq(schema.eventPerson.personId, schema.person.id))
      .where(eq(schema.eventPerson.eventId, eventId)),
    loadVehicles(eventId),
  ]);

  const practice = coords(settings.practiceRoomLat, settings.practiceRoomLng);
  const start = await startPoint(event, settings);
  const chained = start.mode !== "practice_room";
  const venuePos = coords(venue?.lat, venue?.lng);
  const byPerson = new Map(attendees.map((a) => [a.person.id, a]));
  const coming = attendees.filter((a) => a.ep.attending);
  const homeOf = (personId: string | null): LatLng | null => {
    const a = personId ? byPerson.get(personId) : null;
    return a ? (coords(a.ep.originLat, a.ep.originLng) ?? coords(a.person.lat, a.person.lng)) : null;
  };
  /** Where a rider gets in / out: their seat's own address, else their home. */
  const stopPos = (x: { personId: string; stopLat: number | null; stopLng: number | null }) => coords(x.stopLat, x.stopLng) ?? homeOf(x.personId);

  const nameOf = (personId: string) => byPerson.get(personId)?.person.name ?? "?";

  const notes: string[] = [];
  if (!routingEnabled()) notes.push("Nincs Google API kulcs, a menetidők becslések.");
  else {
    if (!practice) notes.push("A próbaterem címének nincs koordinátája (Beállítások).");
    if (chained && !start.pos) notes.push(start.mode === "custom" ? "Az indulási címnek nincs koordinátája." : "Az előző esemény helyszínének nincs koordinátája.");
    if (!venue) notes.push("Nincs helyszín megadva.");
    else if (!venuePos) notes.push("A helyszín címének nincs koordinátája.");
  }
  const route = (r: RouteRequest) => safe(() => computeRoute(r, opts));

  let timeline = computeTimeline(event, steps, settings).steps;
  const firstBandId = activeSteps(timeline).find((s) => s.moveType === "band")?.id;
  /** Where a place of a move is. The day's first trip starts from the start point. */
  const placePos = (s: ComputedStep, place: MovePlace | null | undefined, which: "from" | "to"): LatLng | null => {
    if (place === "venue") return venuePos;
    if (place === "custom") return coords(s.placeLat, s.placeLng);
    if (place === "practice_room") return which === "from" && chained && s.id === firstBandId ? start.pos : practice;
    return null;
  };
  const carNotes = new Map<string, string | null>();
  const seatUpdates = new Map<string, { offsetMin: number | null; sort: number }>();
  const routeMins = new Map<string, number | null>();

  /** One vehicle's route through riders' homes / en-route stops; stores offsets and visiting order. */
  async function vehicleRoute(
    carId: string,
    stops: { seatId: string; personId: string; pos: LatLng | null }[],
    origin: LatLng | null,
    destination: LatLng | null,
    departAt: Date | null,
  ) {
    if (!routingEnabled() || !origin || !destination) return null;
    // A stop without coordinates must not break the whole car: route around it, name it in the note.
    // Stops go in a fixed order (Google reorders them anyway), so reordering the riders in the
    // car asks the same question again and the cached answer is used.
    const list = stops.filter((s) => s.pos).sort((a, b) => a.personId.localeCompare(b.personId));
    const missing = stops.filter((s) => !s.pos).map((s) => nameOf(s.personId));
    const r = await route({ origin, destination, waypoints: list.map((s) => s.pos!), mode: "DRIVE", departAt, optimizeOrder: true });
    if (r.error) carNotes.set(carId, `Útvonal hiba: ${r.error}`);
    else if (missing.length)
      carNotes.set(carId, `${missing.join(", ")}: a címnek nincs koordinátája (válaszd ki a címet a javaslatok közül), ezért az ő ideje nem számolható.`);
    if (!r.value) return null;
    list.forEach((s, i) => seatUpdates.set(s.seatId, { offsetMin: r.value!.waypointOffsets[i] ?? null, sort: Math.max(0, r.value!.order.indexOf(i)) }));
    return r.value.minutes;
  }

  // 1) Band moves.
  const computed = new Map<string, number | null>();
  await Promise.all(
    activeSteps(timeline)
      .filter((s) => s.moveType === "band")
      .map(async (s) => {
        const from = placePos(s, s.moveFrom, "from");
        const to = placePos(s, s.moveTo, "to");
        let baseline: number | null = null;
        if (routingEnabled() && from && to) {
          const r = await route({ origin: from, destination: to, mode: "DRIVE", departAt: s.start });
          baseline = r.value?.minutes ?? null;
          if (r.error) notes.push(`Útvonal hiba (${s.label}): ${r.error}`);
          else if (!r.value) notes.push(`Nem található autós útvonal: ${s.label}.`);
        } else if (routingEnabled() && (!from || !to) && (s.moveFrom === "custom" || s.moveTo === "custom")) {
          notes.push(`${s.label}: az egyéni helynek nincs koordinátája.`);
        }
        const plan: PlanVehicle[] = [];
        const back = directSide(s, timeline) === "back";
        await Promise.all(
          cars
            // Someone's own car on their own way is routed with them (2), not with the band.
            .filter((c) => c.stepId === s.id && !c.ownWay)
            .map(async (c) => {
              // Stops on the way: only dropping someone off on the way back (before the concert they're with the team).
              const enroute = back ? seats.filter((x) => x.eventCarId === c.id && x.stop === "enroute") : [];
              const min = enroute.length
                ? await vehicleRoute(c.id, enroute.map((x) => ({ seatId: x.id, personId: x.personId, pos: stopPos(x) })), from, to, s.start)
                : baseline;
              if (!c.driverId) carNotes.set(c.id, "Nincs sofőr.");
              routeMins.set(c.id, min);
              plan.push({
                id: c.id,
                stepId: s.id,
                carId: c.carId,
                driverId: c.driverId,
                routeMin: min,
                seats: enroute.map((x) => ({ personId: x.personId, stop: x.stop, offsetMin: null })),
              });
            }),
        );
        computed.set(s.id, bandMoveMinutes(baseline, plan));
      }),
  );
  await Promise.all(
    steps
      .filter((s) => s.kind === "move" && s.computedMin !== (computed.get(s.id) ?? null))
      .map((s) => db.update(schema.eventStep).set({ computedMin: computed.get(s.id) ?? null }).where(eq(schema.eventStep.id, s.id))),
  );
  for (const s of steps) if (s.kind === "move") s.computedMin = computed.get(s.id) ?? null;
  timeline = computeTimeline(event, steps, settings).steps;

  // 2) Getting there and going home: the Gyülekezés / Hazaindulás cars, own cars on their own way
  //    (any move), and everyone going their own way on a move.
  const statusOf = statusFinder(
    timeline,
    coming.map((a) =>
      ownWaysOf({ personId: a.person.id, thereStepId: a.ep.thereStepId, backStepId: a.ep.backStepId, mode: a.ep.travelMode ?? a.person.travelMode }, vehicles),
    ),
    vehicles,
  );
  const personMoves: { stepId: string; personId: string; travelMin: number | null; travelNote: string | null }[] = [];
  await Promise.all(
    activeSteps(timeline)
      .filter((s) => s.kind === "move" && s.moveType)
      .map(async (s) => {
        const there = directSide(s, timeline) === "there";
        const homeMove = s.moveType === "gather" || s.moveType === "disperse";
        // The other end of the trip: where they go to (there) / leave from (back).
        const place = there ? placePos(s, s.moveTo, "to") : placePos(s, s.moveFrom, "from");
        const deadline = s.moveType === "gather" ? gatherDeadline(s, settings.arrivalBufferMin) : ownDeadline(s, settings.arrivalBufferMin);
        const inCar = new Set<string>();
        await Promise.all(
          cars
            .filter((c) => c.stepId === s.id && (homeMove || c.ownWay))
            .map(async (c) => {
              const riders = seats.filter((x) => x.eventCarId === c.id);
              riders.forEach((x) => inCar.add(x.personId));
              if (!c.driverId) {
                carNotes.set(c.id, "Nincs sofőr.");
                routeMins.set(c.id, null);
                return;
              }
              inCar.add(c.driverId);
              const home = homeOf(c.driverId);
              if (!home && routingEnabled()) carNotes.set(c.id, "A sofőrnek nincs címe koordinátával.");
              // Gathering / going home: pick-ups at home; an own car on a trip: wherever they get out.
              const stops = riders
                .filter((x) => x.stop === "home" || (!homeMove && x.stop !== "none"))
                .map((x) => ({ seatId: x.id, personId: x.personId, pos: stopPos(x) }));
              let min: number | null;
              if (there) {
                // Traffic an hour before the deadline: not from the last answer, which would move the
                // departure (and the cache slot) and ask again.
                min = await vehicleRoute(c.id, stops, home, place, deadline && new Date(deadline.getTime() - 60 * 60_000));
              } else {
                min = await vehicleRoute(c.id, stops, place, home, s.start);
              }
              routeMins.set(c.id, min);
            }),
        );
        // Their own way on this move, not in a car.
        await Promise.all(
          coming
            .filter((a) => !inCar.has(a.person.id) && statusOf(s, a.person.id) === "own")
            .map(async ({ ep, person }) => {
              const home = coords(ep.originLat, ep.originLng) ?? coords(person.lat, person.lng);
              const mode = ep.travelMode ?? person.travelMode;
              let travelMin: number | null = null;
              let travelNote: string | null = null;
              if (!routingEnabled()) travelNote = "Nincs Google API kulcs.";
              else if (!home) travelNote = ep.originAddress ? "Az indulási címnek nincs koordinátája." : "Nincs lakcím koordinátával.";
              else if (!place) travelNote = there ? "Az úti célnak nincs koordinátája." : "Az indulási helynek nincs koordinátája.";
              else if (there) {
                if (!deadline) travelNote = "Nincs időpont.";
                else {
                  const r = await route({
                    origin: home,
                    destination: place,
                    mode,
                    arriveBy: mode === "TRANSIT" ? deadline : null,
                    departAt: mode === "TRANSIT" ? null : new Date(deadline.getTime() - 30 * 60_000),
                  });
                  travelMin = r.value?.minutes ?? null;
                  if (r.error) travelNote = `Útvonal hiba: ${r.error}`;
                  else if (!r.value) travelNote = "Nem található útvonal ezzel a közlekedési móddal.";
                }
              } else {
                const r = await route({ origin: place, destination: home, mode, departAt: s.start });
                travelMin = r.value?.minutes ?? null;
                if (r.error) travelNote = `Útvonal hiba: ${r.error}`;
                else if (!r.value)
                  travelNote =
                    mode === "TRANSIT"
                      ? "Ekkor már nincs tömegközlekedési kapcsolat: kell valaki, aki hazaviszi."
                      : "Nem található útvonal ezzel a közlekedési móddal.";
              }
              personMoves.push({ stepId: s.id, personId: person.id, travelMin, travelNote });
            }),
        );
      }),
  );

  await Promise.all([
    ...cars.map((c) =>
      db
        .update(schema.eventCar)
        .set({ routeMin: routeMins.get(c.id) ?? null, routeNote: carNotes.get(c.id) ?? null })
        .where(eq(schema.eventCar.id, c.id)),
    ),
    ...seats.map((x) => {
      const u = seatUpdates.get(x.id);
      return db
        .update(schema.eventSeat)
        .set({ offsetMin: u?.offsetMin ?? null, ...(u ? { sort: u.sort } : {}) })
        .where(eq(schema.eventSeat.id, x.id));
    }),
    db.delete(schema.personMove).where(eq(schema.personMove.eventId, eventId)),
  ]);
  if (personMoves.length) {
    // onConflict: a recompute running at the same moment may have written them already.
    await db
      .insert(schema.personMove)
      .values(personMoves.map((p) => ({ ...p, eventId })))
      .onConflictDoUpdate({
        target: [schema.personMove.stepId, schema.personMove.personId],
        set: { travelMin: sql`excluded.travel_min`, travelNote: sql`excluded.travel_note` },
      });
  }
  await db
    .update(schema.event)
    .set({ routesComputedAt: new Date(), routesNote: notes.length ? notes.join(" ") : null })
    .where(eq(schema.event.id, eventId));

  // 3) Home belongings ride in the gathering cars; then the gear moves this event implies.
  await syncGatherHomeGear(eventId, timeline);
  await regenerateEventMoves(event, timeline);
}

/** Add everyone who comes by default (every member, and crew who chose so) to an event (used on creation). */
export async function addDefaultAttendees(eventId: string) {
  const members = await db
    .select({ id: schema.person.id })
    .from(schema.person)
    .where(eq(schema.person.comesByDefault, true));
  if (members.length) {
    await db
      .insert(schema.eventPerson)
      .values(members.map((m) => ({ eventId, personId: m.id })))
      .onConflictDoNothing();
  }
}
