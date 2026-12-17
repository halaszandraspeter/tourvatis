import "server-only";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { BundleSize, SeatStop } from "@/db/schema";
import { accentKey, type AccentKey } from "./colors";
import { loadCarColors } from "./car-colors";
import { carAtHand, directSide, homeTime, ownWaysOf, statusFinder, leaveTime, movePlans, scheduleVehicle, type PersonMovePlan, type VehicleSchedule } from "./moves";
import { loadVehicles, startPoint } from "./recompute";
import { getSettings } from "./settings";
import { activeSteps, carriesGear, computeTimeline, outboundMove, returnMove, stepLabel, type ComputedStep, type MovePlace, type MoveType } from "./timeline";
import { gearContents, homeGearChoice, locationNamer, projectedLocations } from "./gear-server";
import { duplicateItems, insideAny } from "./gear-tree";
import type { TravelMode } from "./labels";
import { sameLoc, type Loc } from "./gear";
import { sourceMove } from "./board";

export type BoardSeat = {
  seatId: string;
  personId: string;
  name: string;
  pictureId?: string | null;
  /** chosen colour (null: automatic) */
  color?: string | null;
  stop: SeatStop;
  /** picked up / dropped here instead of at home */
  stopAddress?: string | null;
  at: Date | null;
  address: string | null;
  /** this event's address for them instead of their home (see BoardPerson.origin) */
  origin?: string | null;
  /** The car this person sat in on the move before, when it was a different one. */
  fromCar?: string | null;
};
export type BoardPerson = {
  personId: string;
  name: string;
  pictureId?: string | null;
  /** chosen colour (null: automatic) */
  color?: string | null;
  /** where they start from / go home to on this event, when not their home address */
  origin?: string | null;
  /** their home address */
  home?: string | null;
};
export type PoolPerson = BoardPerson & {
  /** goes their own way on this very move (see moves.ts): set, not waiting for a car */
  own?: boolean;
  /** what choosing an own way on this move would undo on other moves ("Gyülekezés: BBB-222") */
  ownWayLoses?: string[];
  note?: string | null;
  mode?: TravelMode | null;
  time?: Date | null;
  ownCars?: { carId: string; plate: string; color: AccentKey }[];
  /** going home: their car came to this event, so it goes home with them (no other own way) */
  carBound?: boolean;
};
export type BoardBundle = {
  bundleId: string;
  name: string;
  size?: BundleSize | null;
  pictureId?: string | null;
  /** a container (case, bag) rather than a single item */
  container?: boolean;
  /** containers: names of what's inside */
  contents?: string[];
  /** containers: what's inside, with pictures (for the gear cards) */
  contentItems?: { name: string; pictureId: string | null }[];
  /** items: names of the containers they are in */
  inside?: string[];
  /** whose it is (null: közös) */
  ownerId?: string | null;
  ownerName?: string | null;
};
export type BoardCar = {
  eventCarId: string;
  /** null: the driver's own car without a registered plate */
  carId: string | null;
  plate: string | null;
  /** plate, or "Kata autója" */
  name: string;
  model: string | null;
  seats: number;
  trunkSlots: number;
  color: AccentKey;
  pictureId: string | null;
  driver: BoardPerson | null;
  direct: boolean;
  /** the driver's own car on their own way */
  ownWay: boolean;
  /** an own car before the concert: nobody and nothing else gets in */
  locked: boolean;
  passengers: BoardSeat[];
  /** hint: where it has to come from when that is not simply the practice room. warn: needs a move. */
  bundles: (BoardBundle & { hint?: string | null; warn?: boolean })[];
  /** Gyülekezés / Hazaindulás: riders' home belongings in this car (read-only) */
  /**
   * Gyülekezés: every rider's things kept at home, brought or left at home (a checkbox each);
   * Hazaindulás: what they take home (bring is always true there).
   */
  /** needed: on the event's gear list (null: the event has no gear list) */
  carry: { bundleId: string; name: string; owner: string; bring: boolean; needed: boolean | null }[];
  schedule: VehicleSchedule;
  routeNote: string | null;
};
export type Board = {
  stepId: string;
  label: string;
  moveType: MoveType;
  /** this move carries gear */
  gear: boolean;
  fromLabel: string;
  toLabel: string;
  /** false: still a copy of `sourceLabel`, follows it until opened or edited */
  own: boolean;
  sourceLabel: string | null;
  /** the cars, riders and gear are what a fresh copy of `sourceLabel` would give */
  sameAsSource: boolean;
  /** no cars at all (so no riders or gear either) */
  empty: boolean;
  cars: BoardCar[];
  /** gather / disperse: people travelling on their own; band: people not in a car yet */
  poolPeople: PoolPerson[];
  /** what "direct" means on this move: straight to the venue, or home straight from it */
  directSide: "there" | "back";
  /**
   * How people travel on their own can be set here (Gyülekezés, Hazaindulás; a trip only when the
   * event has no Gyülekezés, so the trip is how they get there). The choice is one per event.
   */
  setsMode: boolean;
  /** Needed gear not in a car yet (all gear when the event has no gear list). */
  poolBundles: (BoardBundle & { where?: string })[];
  /** Gear not on the event's list, offered in the "+ cucc" menus only. */
  otherBundles: BoardBundle[];
  /**
   * "+ cucc" → Minden: every container and every item in no container that is where this move
   * starts (brought here by an earlier trip, kept here, or in one of this move's cars).
   * `where`: the car of this move it is in now.
   */
  hereBundles: (BoardBundle & { where?: string })[];
  /** Gear at the home of someone travelling on their own: they bring it. */
  broughtBy: { bundleId: string; name: string; personName: string }[];
  /** Move instructions for packing (first gear move only). */
  instructions: string[];
  availableCars: { carId: string; plate: string; ownerName: string; color: AccentKey }[];
  /** People who can drive their own car (no plate) in this move. */
  ownCarDrivers: BoardPerson[];
  /** Contradictions with the move it was copied from. */
  warnings: string[];
  /** Going home: gear that can be left in a car for next time (what just came back first). */
  keepable: { cameBack: BoardBundle[]; other: BoardBundle[] } | null;
};

const placeName = (p: MovePlace | null | undefined, ctx: { venue: string; start: string; custom: string | null }) =>
  p === "venue" ? ctx.venue : p === "homes" ? "otthonok" : p === "custom" ? (ctx.custom ?? "egyéni hely") : ctx.start;

/** Event + venue + steps + timeline + attendees with plans + one board per move. */
export async function loadEvent(id: string) {
  const [row] = await db
    .select({ event: schema.event, venue: schema.venue })
    .from(schema.event)
    .leftJoin(schema.venue, eq(schema.event.venueId, schema.venue.id))
    .where(eq(schema.event.id, id));
  if (!row) return null;
  const [steps, attendeeRows, settings, { cars, seats, vehicles }, allCars, allBundles, eventBundles, projected, nameLoc, needRows, colors, personMoves, contents, homeChoice] =
    await Promise.all([
      db.select().from(schema.eventStep).where(eq(schema.eventStep.eventId, id)).orderBy(asc(schema.eventStep.sort)),
      db
        .select({ ep: schema.eventPerson, person: schema.person })
        .from(schema.eventPerson)
        .innerJoin(schema.person, eq(schema.eventPerson.personId, schema.person.id))
        .where(eq(schema.eventPerson.eventId, id))
        .orderBy(asc(schema.person.role), asc(schema.person.name)),
      getSettings(),
      loadVehicles(id),
      db
        .select({ car: schema.car, ownerName: schema.person.name })
        .from(schema.car)
        .innerJoin(schema.person, eq(schema.car.ownerId, schema.person.id))
        .orderBy(asc(schema.car.plate)),
      db
        .select({
          id: schema.bundle.id,
          name: schema.bundle.name,
          kind: schema.bundle.kind,
          size: schema.bundle.size,
          pictureId: schema.bundle.pictureId,
          home: schema.bundle.home,
          homePersonId: schema.bundle.homePersonId,
          ownerId: schema.bundle.ownerId,
          ownerName: schema.person.name,
        })
        .from(schema.bundle)
        .leftJoin(schema.person, eq(schema.bundle.ownerId, schema.person.id))
        .orderBy(asc(schema.bundle.name)),
      db.select().from(schema.eventBundle).where(eq(schema.eventBundle.eventId, id)),
      projectedLocations(id),
      locationNamer(),
      db.select({ bundleId: schema.eventNeed.bundleId }).from(schema.eventNeed).where(eq(schema.eventNeed.eventId, id)),
      loadCarColors(),
      db.select().from(schema.personMove).where(eq(schema.personMove.eventId, id)),
      gearContents(),
      homeGearChoice(id),
    ]);
  const timeline = computeTimeline(row.event, steps, settings);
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
  /** Where the day starts, for display ("próbaterem", a venue name, a hotel address). */
  const startLabel = start.mode === "practice_room" ? "próbaterem" : start.label;
  const venueName = row.venue?.name ?? "helyszín";
  const active = activeSteps(timeline.steps);
  const firstBand = active.find((s) => s.moveType === "band");
  const fromName = (s: ComputedStep) =>
    placeName(s.moveFrom, { venue: venueName, start: s.id === firstBand?.id ? startLabel : "próbaterem", custom: s.placeAddress ?? null });
  const toName = (s: ComputedStep) => placeName(s.moveTo, { venue: venueName, start: "próbaterem", custom: s.placeAddress ?? null });

  const byPerson = new Map(attendeeRows.map((a) => [a.person.id, a]));
  const nameOf = (pid: string) => byPerson.get(pid)?.person.name ?? "?";
  const personOf = (pid: string): BoardPerson => ({
    personId: pid,
    name: nameOf(pid),
    pictureId: byPerson.get(pid)?.person.pictureId ?? null,
    color: byPerson.get(pid)?.person.color ?? null,
    origin: byPerson.get(pid)?.ep.originAddress ?? null,
    home: byPerson.get(pid)?.person.address ?? null,
  });
  const addressOf = (pid: string) => {
    const a = byPerson.get(pid);
    return a ? (a.ep.originAddress ?? a.person.address) : null;
  };
  const attending = attendeeRows.filter((a) => a.ep.attending);
  /** with the team / on their own way / not counted on, per move (see moves.ts) */
  const statusOf = statusFinder(
    timeline.steps,
    attending.map((a) =>
      ownWaysOf({ personId: a.person.id, thereStepId: a.ep.thereStepId, backStepId: a.ep.backStepId, mode: a.ep.travelMode ?? a.person.travelMode }, vehicles),
    ),
    vehicles,
  );
  const travelOf = (stepId: string, pid: string) => personMoves.find((m) => m.stepId === stepId && m.personId === pid);
  const peopleFor = (step: ComputedStep) =>
    attending.map((a) => ({ personId: a.person.id, status: statusOf(step, a.person.id), travelMin: travelOf(step.id, a.person.id)?.travelMin ?? null }));

  const carInfo = new Map(allCars.map((c) => [c.car.id, c]));
  // Whose car came to the event (on any move getting there): it has to go home with them.
  const carCame = new Map<string, Set<string>>();
  for (const v of vehicles) {
    const st = timeline.steps.find((x) => x.id === v.stepId);
    const owner = v.carId ? carInfo.get(v.carId)?.car.ownerId : null;
    if (!owner || !st || directSide(st, timeline.steps) !== "there") continue;
    carCame.set(owner, (carCame.get(owner) ?? new Set()).add(v.carId!));
  }
  /** their own car is where they are when the move starts (see moves.ts) */
  const atHand = carAtHand(timeline.steps, vehicles, statusOf);
  const bundleById = new Map(allBundles.map((b) => [b.id, b]));
  const bundleOf = (bid: string): BoardBundle => {
    const b = bundleById.get(bid);
    const names = (ids: string[] | undefined) => (ids ?? []).flatMap((i) => bundleById.get(i)?.name ?? []);
    return {
      bundleId: bid,
      name: b?.name ?? "?",
      size: b?.size ?? null,
      pictureId: b?.pictureId ?? null,
      container: b?.kind === "container",
      contents: b?.kind === "container" ? names(contents.byContainer.get(bid)) : undefined,
      contentItems:
        b?.kind === "container"
          ? (contents.byContainer.get(bid) ?? []).flatMap((i) => {
              const it = bundleById.get(i);
              return it ? [{ name: it.name, pictureId: it.pictureId ?? null }] : [];
            })
          : undefined,
      inside: b?.kind === "item" ? names(contents.byItem.get(bid)) : undefined,
      ownerId: b?.ownerId ?? null,
      ownerName: b?.ownerName ?? null,
    };
  };
  const needed = new Set(needRows.map((n) => n.bundleId));
  // Unticked under "Otthonról hozzák": stays at home, so no card asks for it or offers it. The
  // cards don't decide what's needed: a thing on the event's gear list is still asked for ("Lemarad").
  const leftHome = new Set(
    allBundles.filter((b) => b.home === "person_home" && !homeChoice.bring(b.id) && !homeChoice.byDefault(b.id, { listOnly: true })).map((b) => b.id),
  );
  const gearMoves = active.filter((s) => carriesGear(s));
  const firstGear = gearMoves[0] ?? null;
  const moveSteps = timeline.steps.filter((s) => s.kind === "move");

  const plansByStep = new Map<string, Map<string, PersonMovePlan>>();
  for (const s of moveSteps) {
    if (s.skipReason === null) plansByStep.set(s.id, movePlans(s, timeline.steps, vehicles, peopleFor(s), settings.arrivalBufferMin));
  }

  // Home belongings loaded at the gathering (see syncGatherHomeGear): they are in that car when
  // the band leaves, so later trips start from there.
  const gatherStepIds = new Set(timeline.steps.filter((s) => s.moveType === "gather").map((s) => s.id));
  const masterCar = new Map(cars.map((c) => [c.id, c.carId]));
  const gatherLoad = new Map<string, string>();
  for (const b of eventBundles) {
    const carId = masterCar.get(b.eventCarId ?? "");
    if (gatherStepIds.has(b.stepId) && carId) gatherLoad.set(b.bundleId, carId);
  }
  const locBeforeBand = (bid: string): Loc | undefined => {
    const carId = gatherLoad.get(bid);
    return carId ? { type: "car", carId } : projected.locs.get(bid);
  };
  /** Things someone keeps at home that take part in this event. */
  const eventGearIds = new Set(eventBundles.map((b) => b.bundleId));
  const homeThingsOf = (personId: string) =>
    allBundles.filter((b) => b.home === "person_home" && b.homePersonId === personId && eventGearIds.has(b.id)).map((b) => ({ id: b.id, name: b.name }));

  // Gear packed into someone's own car after the concert goes home with them: later moves don't count on it.
  const goneHomeBy = (step: ComputedStep) => {
    const order = new Map(timeline.steps.map((x, i) => [x.id, i]));
    const mine = order.get(step.id) ?? 0;
    const cars = new Set(
      vehicles.filter((v) => v.ownWay && (order.get(v.stepId) ?? 0) < mine && directSide(timeline.steps.find((x) => x.id === v.stepId)!, timeline.steps) === "back").map((v) => v.id),
    );
    return new Set(eventBundles.filter((b) => b.eventCarId && cars.has(b.eventCarId)).map((b) => b.bundleId));
  };

  const buildBoard = (step: ComputedStep): Board => {
    const side = directSide(step, timeline.steps);
    const status = (pid: string) => statusOf(step, pid);
    const goneHome = goneHomeBy(step);
    const moveCars = cars.filter((c) => c.stepId === step.id);
    const instructions: string[] = [];
    const placed = new Set<string>();
    const isFirstGear = step.id === firstGear?.id;
    const here = eventBundles.filter((b) => b.stepId === step.id);
    const hereIds = new Set(here.map((b) => b.bundleId));
    const boardCars: BoardCar[] = moveCars.map((c) => {
      const info = c.carId ? carInfo.get(c.carId) : undefined;
      const plan = vehicles.find((v) => v.id === c.id)!;
      const schedule = scheduleVehicle(plan, step, side, settings.arrivalBufferMin);
      if (c.driverId) placed.add(c.driverId);
      const riders = seats.filter((s) => s.eventCarId === c.id);
      const passengers = riders.map((s) => {
        placed.add(s.personId);
        return {
          seatId: s.id,
          personId: s.personId,
          name: nameOf(s.personId),
          pictureId: byPerson.get(s.personId)?.person.pictureId ?? null,
          color: byPerson.get(s.personId)?.person.color ?? null,
          stop: s.stop,
          stopAddress: s.stopAddress ?? null,
          origin: byPerson.get(s.personId)?.ep.originAddress ?? null,
          at: schedule.stops.find((x) => x.personId === s.personId)?.at ?? null,
          address: addressOf(s.personId),
        };
      });
      const riderIds = new Set([c.driverId, ...riders.map((s) => s.personId)]);
      return {
        eventCarId: c.id,
        carId: c.carId,
        plate: info?.car.plate ?? null,
        name: info?.car.plate ?? (c.driverId ? `${nameOf(c.driverId)} autója` : "Autó"),
        model: info?.car.model ?? null,
        seats: info?.car.seats ?? 5,
        trunkSlots: info?.car.trunkSlots ?? 0,
        color: c.carId ? (colors.get(c.carId) ?? "slate") : c.driverId ? accentKey(c.driverId, byPerson.get(c.driverId)?.person.color) : "slate",
        pictureId: info?.car.pictureId ?? null,
        driver: c.driverId ? personOf(c.driverId) : null,
        direct: schedule.direct,
        ownWay: c.ownWay,
        // Before the concert an own car carries only its driver and their things.
        locked: c.ownWay && side === "there",
        passengers,
        bundles: here
          .filter((b) => b.eventCarId === c.id)
          .map((b) => {
            const base = bundleOf(b.bundleId);
            if (insideAny(b.bundleId, hereIds, contents)) {
              const inBox = (contents.byItem.get(b.bundleId) ?? []).filter((x) => hereIds.has(x)).flatMap((x) => bundleById.get(x)?.name ?? []);
              return { ...base, hint: `a(z) ${inBox.join(", ")} csomagban is benne van`, warn: true };
            }
            if (!isFirstGear || !c.carId) return base;
            const loc = locBeforeBand(b.bundleId);
            if (!loc || loc.type === "practice_room" || sameLoc(loc, { type: "car", carId: c.carId })) {
              return { ...base, hint: loc?.type === "car" ? "már az autóban" : null };
            }
            if (loc.type === "person_home" && riderIds.has(loc.personId)) return { ...base, hint: `${nameOf(loc.personId)} hozza` };
            instructions.push(`${base.name}: ${nameLoc(loc)} → ${info?.car.plate}`);
            return { ...base, hint: `innen: ${nameLoc(loc)}`, warn: true };
          })
          // Same order on every move, whatever order they were put in.
          .sort((x, y) => x.name.localeCompare(y.name, "hu")),
        // Gyülekezés: belongings riders bring from home; Hazaindulás: what they take home.
        carry:
          step.moveType === "gather"
            ? allBundles
                .filter((b) => b.home === "person_home" && b.homePersonId && riderIds.has(b.homePersonId) && !contents.byItem.has(b.id))
                .map((b) => ({ bundleId: b.id, name: b.name, owner: nameOf(b.homePersonId!), bring: homeChoice.bring(b.id), needed: homeChoice.hasList ? homeChoice.byDefault(b.id) : null }))
                .sort((x, y) => x.owner.localeCompare(y.owner, "hu") || x.name.localeCompare(y.name, "hu"))
            : step.moveType === "disperse"
              ? [...riderIds]
                  .filter(Boolean)
                  .flatMap((pid) => homeThingsOf(pid!).map((t) => ({ bundleId: t.id, name: t.name, owner: nameOf(pid!), bring: true, needed: true })))
              : [],
        schedule,
        routeNote: c.routeNote,
      };
    });

    const gear = carriesGear(step);
    const bundledHere = new Set(here.map((b) => b.bundleId));
    const myIndex = gearMoves.findIndex((g) => g.id === step.id);
    const earlierIds = new Set(gearMoves.slice(0, Math.max(0, myIndex)).map((g) => g.id));
    const earlierGear = new Set(eventBundles.filter((b) => earlierIds.has(b.stepId)).map((b) => b.bundleId));
    // Asked for: the gear list (or everything without one); on later moves whatever came along too.
    const wanted = (bid: string) =>
      !goneHome.has(bid) && !leftHome.has(bid) && (gatherLoad.has(bid) || (needed.size ? needed.has(bid) || earlierGear.has(bid) : !earlierGear.size || earlierGear.has(bid)));
    // An item travels inside its container: it isn't asked for on its own when one of its
    // containers is wanted or already packed on this move.
    const wantedIds = new Set(allBundles.filter((b) => wanted(b.id)).map((b) => b.id));
    const covered = (bid: string) => insideAny(bid, wantedIds, contents) || insideAny(bid, bundledHere, contents);
    const unbundled = gear ? allBundles.filter((b) => !bundledHere.has(b.id) && wanted(b.id) && !covered(b.id)) : [];
    const others = gear ? allBundles.filter((b) => !bundledHere.has(b.id) && !leftHome.has(b.id) && (!wanted(b.id) || covered(b.id))) : [];
    // Where each piece of gear is when this move starts, to offer only what's actually here.
    const placeKey = (p: string | null | undefined, s: ComputedStep) => (p === "custom" ? `custom:${(s.placeAddress ?? "").trim().toLowerCase()}` : (p ?? ""));
    const herePlace = placeKey(step.moveFrom, step);
    // Gear trips before this move (going home isn't a gear trip itself, so go by the run sheet's order).
    const order = new Map(timeline.steps.map((x, i) => [x.id, i]));
    const earlierMoves = gearMoves.filter((g) => (order.get(g.id) ?? 0) < (order.get(step.id) ?? 0));
    const lastTrip = new Map<string, number>();
    earlierMoves.forEach((m, i) => eventBundles.filter((b) => b.stepId === m.id).forEach((b) => lastTrip.set(b.bundleId, i)));
    const moveCarIds = new Set(moveCars.flatMap((c) => (c.carId ? [c.carId] : [])));
    const carOfHere = new Map(here.flatMap((b) => {
      const c = boardCars.find((x) => x.eventCarId === b.eventCarId);
      return c ? [[b.bundleId, c.name] as const] : [];
    }));
    const isHere = (bid: string): boolean => {
      if (bundledHere.has(bid)) return true;
      if (goneHome.has(bid)) return false;
      // Carried on an earlier trip (itself or in a container): it's where that trip went.
      const i = Math.max(-1, ...[bid, ...(contents.byItem.get(bid) ?? [])].map((x) => lastTrip.get(x) ?? -1));
      if (i >= 0) return placeKey(earlierMoves[i].moveTo, earlierMoves[i]) === herePlace;
      const loc = locBeforeBand(bid) ?? { type: "practice_room" as const };
      if (loc.type === "car") return moveCarIds.has(loc.carId);
      if (loc.type === "person_home") return herePlace === "homes";
      return herePlace === "practice_room";
    };
    const hereBundles = gear || step.moveType === "disperse"
      ? allBundles
          .filter((b) => (b.kind === "container" || !(contents.byItem.get(b.id) ?? []).length) && isHere(b.id))
          .map((b) => ({ ...bundleOf(b.id), where: carOfHere.get(b.id) }))
      : [];
    const plans = plansByStep.get(step.id);
    // Not counted on here (their own way is on another move): not in the pool either.
    const pool = attending.filter((a) => !placed.has(a.person.id) && status(a.person.id) !== "away");
    const setsMode = true;
    // Someone on their own way (here or later) brings the gear that lives at their home.
    const selfTravellers = new Set(attending.filter((a) => !placed.has(a.person.id) && status(a.person.id) !== "team").map((a) => a.person.id));
    const broughtBy = isFirstGear
      ? unbundled.flatMap((b) => {
          const loc = locBeforeBand(b.id);
          return loc?.type === "person_home" && selfTravellers.has(loc.personId) ? [{ bundleId: b.id, name: b.name, personName: nameOf(loc.personId) }] : [];
        })
      : [];
    const brought = new Set(broughtBy.map((b) => b.bundleId));
    const usedCarIds = new Set(moveCars.map((c) => c.carId));
    const drivers = new Set(moveCars.map((c) => c.driverId));
    const src = sourceMove(steps, step.id);
    return {
      stepId: step.id,
      label: stepLabel(step),
      moveType: step.moveType!,
      gear,
      fromLabel: fromName(step),
      toLabel: toName(step),
      own: steps.find((s) => s.id === step.id)!.manifestOwn || !src,
      sourceLabel: src ? src.label : null,
      // A move still following its source is that copy; edited ones are compared below.
      sameAsSource: Boolean(src) && !steps.find((s) => s.id === step.id)!.manifestOwn,
      empty: boardCars.length === 0,
      cars: boardCars,
      setsMode,
      poolPeople: pool.map((a) => {
        const p = plans?.get(a.person.id);
        const note = travelOf(step.id, a.person.id)?.travelNote ?? null;
        const t = p?.kind === "self" ? (step.moveType === "gather" ? p.start : p.end) : null;
        return {
          ...personOf(a.person.id),
          own: status(a.person.id) === "own",
          note: step.moveType === "band" ? null : (note ?? (t ? null : "még nincs számolva")),
          // How they travel on their own (this event's choice, else their usual one).
          // Chosen for this event (Gyülekezés / Hazaindulás pool): null = not set up yet.
          mode: status(a.person.id) === "own" ? ((a.ep.travelMode ?? a.person.travelMode) as TravelMode) : null,
          // Their own registered cars not used in this trip yet (offered as "with my car").
          ownCars: allCars
            .filter((c) => c.car.ownerId === a.person.id && !usedCarIds.has(c.car.id) && atHand(step.id, a.person.id, c.car.id))
            .map((c) => ({ carId: c.car.id, plate: c.car.plate, color: colors.get(c.car.id) ?? ("slate" as const) })),
          time: t,
          // Only while that car is where they are: left at the practice room, they ride back with the team.
          carBound: side === "back" && [...(carCame.get(a.person.id) ?? [])].some((carId) => atHand(step.id, a.person.id, carId)),
        };
      }),
      directSide: side,
      poolBundles: unbundled
        .filter((b) => !brought.has(b.id))
        .map((b) => ({ ...bundleOf(b.id), where: isFirstGear ? nameLoc(locBeforeBand(b.id) ?? null) : undefined })),
      otherBundles: others.map((b) => bundleOf(b.id)),
      hereBundles,
      broughtBy,
      instructions,
      availableCars: allCars
        .filter((c) => !usedCarIds.has(c.car.id))
        .map((c) => ({ carId: c.car.id, plate: c.car.plate, ownerName: c.ownerName, color: colors.get(c.car.id) ?? ("slate" as const) })),
      ownCarDrivers: attending
        .filter((a) => !drivers.has(a.person.id) && status(a.person.id) !== "away")
        .map((a) => personOf(a.person.id)),
      warnings: [],
      keepable:
        step.moveType === "disperse"
          ? (() => {
              const before = gearMoves.filter((g) => g.start && step.start && g.start < step.start).at(-1);
              const came = new Set(before ? eventBundles.filter((b) => b.stepId === before.id).map((b) => b.bundleId) : []);
              const free = allBundles.filter((b) => !bundledHere.has(b.id));
              return {
                cameBack: free.filter((b) => came.has(b.id)).map((b) => bundleOf(b.id)),
                other: free.filter((b) => !came.has(b.id)).map((b) => bundleOf(b.id)),
              };
            })()
          : null,
    };
  };
  const boards = moveSteps.filter((s) => s.skipReason === null).map(buildBoard);

  // Who sat in which car on the move before: changing cars.
  const lastCar = new Map<string, string>();
  for (const b of boards) {
    for (const c of b.cars) {
      for (const p of c.passengers) {
        const prev = lastCar.get(p.personId);
        p.fromCar = prev && prev !== c.name ? prev : null;
      }
    }
    for (const c of b.cars) {
      for (const pid of [c.driver?.personId, ...c.passengers.map((p) => p.personId)]) {
        if (!pid) continue;
        lastCar.set(pid, c.name);
      }
    }
  }

  // Whether a move edited on its own still matches the one it copies (then re-copying changes nothing).
  for (const b of boards) {
    if (!b.own || !b.sourceLabel) continue;
    const src = sourceMove(steps, b.stepId);
    const from = src && boards.find((x) => x.stepId === src.id);
    if (!from) continue;
    const shape = (x: Board, withGear: boolean) =>
      x.cars
        .map((c) =>
          [
            c.carId ?? `driver:${c.driver?.personId ?? ""}`,
            c.driver?.personId ?? "",
            c.passengers.map((p) => p.personId).sort().join(","),
            withGear ? c.bundles.map((g) => g.bundleId).sort().join(",") : "",
          ].join("|"),
        )
        .sort()
        .join(";");
    const withGear = b.gear && from.gear;
    b.sameAsSource = shape(b, withGear) === shape(from, withGear);
  }

  // Choosing an own way on a move takes them out of the moves it covers: say what that undoes.
  {
    const order = new Map(timeline.steps.map((x, i) => [x.id, i]));
    for (const b of boards) {
      const mine = order.get(b.stepId) ?? 0;
      const covered = boards.filter(
        (o) => o !== b && o.directSide === b.directSide && (b.directSide === "there" ? (order.get(o.stepId) ?? 0) < mine : (order.get(o.stepId) ?? 0) > mine),
      );
      for (const p of b.poolPeople) {
        const ep = byPerson.get(p.personId)?.ep;
        const ownElsewhere = b.directSide === "there" ? ep?.thereStepId : ep?.backStepId;
        const loses = covered.flatMap((o) => {
          const car = o.cars.find((c) => c.driver?.personId === p.personId || c.passengers.some((x) => x.personId === p.personId));
          return car ? [`${o.label}: ${car.name}`] : [];
        });
        const other = ownElsewhere && ownElsewhere !== b.stepId ? boards.find((o) => o.stepId === ownElsewhere) : undefined;
        if (other) loses.push(`${other.label}: saját úton`);
        if (loses.length) p.ownWayLoses = loses;
      }
    }
  }

  const gatherStep = active.find((s) => s.moveType === "gather") ?? null;
  const disperseStep = [...active].reverse().find((s) => s.moveType === "disperse") ?? null;
  const outStep = outboundMove(timeline.steps);
  const backStep = returnMove(timeline.steps);
  const carOf = (stepId: string | undefined, plan: PersonMovePlan | undefined) => {
    if (!stepId || !plan || (plan.kind !== "driver" && plan.kind !== "rider")) return null;
    const c = boards.find((x) => x.stepId === stepId)?.cars.find((x) => x.eventCarId === plan.vehicleId);
    return c ? { name: c.name, plate: c.plate, model: c.model, color: c.color, driverName: c.driver?.name ?? null } : null;
  };

  const attendees = attendeeRows.map(({ ep, person }) => {
    // Their way there starts on the gathering, or on the move they go their own way on (the same
    // for the way home); with no gathering, on the trip there.
    const thereStep = active.find((x) => x.id === ep.thereStepId) ?? gatherStep ?? outStep;
    const backStep = active.find((x) => x.id === ep.backStepId) ?? disperseStep;
    const gather = ep.attending && thereStep ? plansByStep.get(thereStep.id)?.get(person.id) : undefined;
    const disperse = ep.attending && backStep ? plansByStep.get(backStep.id)?.get(person.id) : undefined;
    const out = ep.attending && outStep ? plansByStep.get(outStep.id)?.get(person.id) : undefined;
    return {
      ep,
      person,
      mode: ep.travelMode ?? person.travelMode,
      origin: ep.originAddress ?? person.address,
      /** where their way there ends ("próbaterem", the venue…) */
      thereTo: thereStep ? toName(thereStep) : null,
      gather: gather ?? null,
      disperse: disperse ?? null,
      gatherCar: carOf(thereStep?.id, gather),
      disperseCar: carOf(backStep?.id, disperse),
      outCar: carOf(outStep?.id, out),
      gatherNote: thereStep ? (travelOf(thereStep.id, person.id)?.travelNote ?? null) : null,
      disperseNote: backStep ? (travelOf(backStep.id, person.id)?.travelNote ?? null) : null,
      /** When this person has to leave home / be ready to be picked up. */
      leaveAt: leaveTime(gather),
      /** When this person is expected home. */
      homeAt: homeTime(disperse),
    };
  });

  /** The event's gear list with where each item is packed (first move carrying gear). */
  const firstBoard = firstGear ? boards.find((b) => b.stepId === firstGear.id) : undefined;
  /** Items the gear list brings more than once (on their own and in a container, or in two containers). */
  const needDuplicates = duplicateItems(needed, contents).map((d) => ({
    name: bundleById.get(d.itemId)?.name ?? "?",
    sources: d.sources.map((x) => (x === d.itemId ? "külön" : (bundleById.get(x)?.name ?? "?"))),
  }));
  const needs = [...needed]
    .map((bid) => {
      const car = firstBoard?.cars.find((c) => c.bundles.some((b) => b.bundleId === bid));
      const brought = firstBoard?.broughtBy.find((b) => b.bundleId === bid);
      // A container's items, for its opened card (as on the gear page).
      const items = (contents.byContainer.get(bid) ?? []).flatMap((i) => {
        const x = bundleById.get(i);
        return x ? [{ id: x.id, name: x.name, pictureId: x.pictureId ?? null }] : [];
      }).sort((x, y) => x.name.localeCompare(y.name, "hu"));
      return { ...bundleOf(bid), items, carPlate: car?.name ?? null, carColor: car?.color ?? null, broughtBy: brought?.personName ?? null };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "hu"));

  /** Gear that leaves from someone's home for this event (in a car, or brought by them). */
  const homeGear = firstBoard
    ? [...firstBoard.cars.flatMap((c) => c.bundles), ...firstBoard.broughtBy].flatMap((b) => {
        const loc = projected.locs.get(b.bundleId);
        return loc?.type === "person_home" ? [{ bundleId: b.bundleId, name: b.name, personId: loc.personId }] : [];
      })
    : [];

  return {
    ...row,
    steps,
    homeGear,
    needDuplicates,
    timeline,
    attendees,
    settings,
    boards,
    moves: { gather: gatherStep, disperse: disperseStep, out: outStep, back: backStep },
    start,
    startLabel,
    previous,
    next,
    needs,
    carColors: colors,
  };
}

export type LoadedEvent = NonNullable<Awaited<ReturnType<typeof loadEvent>>>;
export type Attendee = LoadedEvent["attendees"][number];

/** An event counts as upcoming until 12 hours after its show starts. */
export function upcomingCutoff() {
  return new Date(Date.now() - 12 * 3600_000);
}
