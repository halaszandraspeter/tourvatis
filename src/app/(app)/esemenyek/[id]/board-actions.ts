"use server";

import { revalidatePath } from "next/cache";
import { and, asc, count, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { logChange, requireAuth } from "@/lib/session";
import { recomputeEvent } from "@/lib/recompute";
import { stopLabel, travelModeLabel, travelModes } from "@/lib/labels";
import { copyMove, fillEmptyDrivers, removePersonFromMove, sourceMove } from "@/lib/board";
import { autoAssignForCar } from "@/lib/gear-server";
import { moveType } from "@/lib/timeline";
import { hasGoogleKey } from "@/lib/google";
import { directSide } from "@/lib/moves";

const optId = z.preprocess((v) => (v === "" || v == null ? null : v), z.uuid().nullable());

const ids = z
  .string()
  .transform((v) => v.split(",").filter(Boolean))
  .pipe(z.array(z.uuid()).min(1, "Válassz legalább egyet"));

const Op = z.discriminatedUnion("op", [
  /** pick: "car:<id>" a registered car, "person:<id>" that person's own car (no plate) */
  z.object({ op: z.literal("addCar"), stepId: z.uuid(), pick: z.string().regex(/^(car|person):[0-9a-f-]{36}$/, "Válassz autót") }),
  z.object({ op: z.literal("removeCar"), eventCarId: z.uuid() }),
  z.object({ op: z.literal("setDriver"), eventCarId: z.uuid(), personId: optId }),
  z.object({
    op: z.literal("placePerson"),
    stepId: z.uuid(),
    personId: z.uuid(),
    /** null = out of every car of this move */
    eventCarId: optId,
    role: z.enum(["driver", "passenger"]).default("passenger"),
  }),
  /** A car's people in order (comma-separated ids): the first drives, the rest ride in this order. */
  z.object({ op: z.literal("arrangeCar"), stepId: z.uuid(), eventCarId: z.uuid(), personIds: ids }),
  /** Where a rider gets in / out; an address (with coordinates) replaces their home for this ride. */
  z.object({
    op: z.literal("setStop"),
    seatId: z.uuid(),
    stop: z.enum(["none", "home", "enroute"]),
    stopAddress: z.string().trim().optional().default(""),
    stopLat: z.coerce.number().optional(),
    stopLng: z.coerce.number().optional(),
  }),
  z.object({ op: z.literal("placeBundle"), stepId: z.uuid(), bundleId: z.uuid(), eventCarId: optId }),
  /** several passengers / several pieces of gear into one car at once (comma-separated ids) */
  z.object({ op: z.literal("placePeople"), stepId: z.uuid(), eventCarId: z.uuid(), personIds: ids }),
  z.object({ op: z.literal("placeBundles"), stepId: z.uuid(), eventCarId: z.uuid(), bundleIds: ids }),
  /** someone's thing kept at home: brought to this event ("1") or left at home ("0") */
  z.object({ op: z.literal("bringHome"), stepId: z.uuid(), bundleId: z.uuid(), bring: z.enum(["1", "0"]) }),
  /** follow the move it is copied from (copies it now) or stop following it (keeps what's on it) */
  z.object({ op: z.literal("mirror"), stepId: z.uuid(), on: z.enum(["1", "0"]) }),
  z.object({ op: z.literal("clearMove"), stepId: z.uuid() }),
  /** the move was opened: from now on it is edited on its own */
  z.object({ op: z.literal("own"), stepId: z.uuid() }),
  /**
   * Their own way on this move (before the concert: from home to its destination; after it: from
   * its start home): on foot / by bike / by public transport, with their own car ("car:<id>"), or
   * "" for none (with the team again).
   */
  z.object({
    op: z.literal("setOwnWay"),
    stepId: z.uuid(),
    personId: z.uuid(),
    how: z.string().regex(/^(|WALK|BICYCLE|TRANSIT|car:[0-9a-f-]{36})$/, "Válassz, hogyan megy"),
  }),
  /**
   * Where someone starts from / goes home to on this event ("" = their home address again).
   * With a seat: they get in / out there too (Gyülekezés / Hazaindulás "Másik cím" / "Otthon").
   */
  z.object({
    op: z.literal("setOrigin"),
    stepId: z.uuid(),
    personId: z.uuid(),
    address: z.string().trim().optional().default(""),
    lat: z.coerce.number().optional(),
    lng: z.coerce.number().optional(),
    seatId: optId.optional(),
  }),

]);
export type BoardOp = z.input<typeof Op>;

/** The event's steps in run sheet order (what "before / after the concert" goes by). */
const stepsOf = (eventId: string) =>
  db.select({ id: schema.eventStep.id, kind: schema.eventStep.kind }).from(schema.eventStep).where(eq(schema.eventStep.eventId, eventId)).orderBy(asc(schema.eventStep.sort));

/**
 * The moves an own way on `stepId` takes someone out of (before the concert: this one and the
 * ones before it; after it: this one and the ones after it), in run sheet order.
 */
async function ownWayCovers(eventId: string, stepId: string) {
  const steps = await db.select().from(schema.eventStep).where(eq(schema.eventStep.eventId, eventId)).orderBy(asc(schema.eventStep.sort));
  const at = (id: string) => steps.findIndex((s) => s.id === id);
  const me = steps.find((s) => s.id === stepId)!;
  const side = directSide({ id: me.id, moveType: moveType(me) }, steps);
  const moves = steps.filter((s) => s.kind === "move" && directSide({ id: s.id, moveType: moveType(s) }, steps) === side);
  return { side, at, moves: moves.filter((s) => (side === "there" ? at(s.id) <= at(stepId) : at(s.id) >= at(stepId))) };
}

/**
 * Going home on this move: whether someone's car came to the event and is here (it was on the
 * move before). Then it goes home with them. Left at the practice room, they ride back with the team.
 */
async function carCame(eventId: string, personId: string, stepId: string) {
  const all = (await db.select().from(schema.eventStep).where(eq(schema.eventStep.eventId, eventId)).orderBy(asc(schema.eventStep.sort))).filter(
    (x) => x.kind === "move" && !x.skipped,
  );
  const i = all.findIndex((x) => x.id === stepId);
  const prev = i > 0 ? all[i - 1] : null;
  const thereIds = all.filter((x) => directSide({ id: x.id, moveType: moveType(x) }, all) === "there").map((x) => x.id);
  if (!prev || !thereIds.length) return false;
  const mine = (ids: string[]) =>
    db
      .select({ carId: schema.eventCar.carId })
      .from(schema.eventCar)
      .innerJoin(schema.car, eq(schema.eventCar.carId, schema.car.id))
      .where(and(inArray(schema.eventCar.stepId, ids), eq(schema.car.ownerId, personId)));
  const came = new Set((await mine(thereIds)).map((c) => c.carId));
  return (await mine([prev.id])).some((c) => c.carId && came.has(c.carId));
}

/**
 * Whether someone's own car is where they are when this move starts (as carAtHand in moves.ts):
 * at home before they've travelled, after that only if it was on the move before.
 */
async function carHere(eventId: string, stepId: string, personId: string, carId: string) {
  const all = (await db.select().from(schema.eventStep).where(eq(schema.eventStep.eventId, eventId)).orderBy(asc(schema.eventStep.sort))).filter(
    (x) => x.kind === "move" && !x.skipped,
  );
  const i = all.findIndex((x) => x.id === stepId);
  if (i <= 0) return true;
  const earlier = all.slice(0, i).map((x) => x.id);
  const cars = await db.select().from(schema.eventCar).where(inArray(schema.eventCar.stepId, earlier));
  const seats = cars.length
    ? await db.select({ eventCarId: schema.eventSeat.eventCarId }).from(schema.eventSeat).where(and(inArray(schema.eventSeat.eventCarId, cars.map((c) => c.id)), eq(schema.eventSeat.personId, personId)))
    : [];
  const [ep] = await db.select().from(schema.eventPerson).where(and(eq(schema.eventPerson.eventId, eventId), eq(schema.eventPerson.personId, personId)));
  const travelled = cars.some((c) => c.driverId === personId) || seats.length > 0 || Boolean(ep?.thereStepId && earlier.includes(ep.thereStepId));
  if (!travelled) return true;
  return cars.some((c) => c.stepId === earlier.at(-1) && c.carId === carId);
}
const NOT_HERE = "Az autója nincs ott: korábban más vitte, vagy nélküle ment.";

/** Put into a car by hand: a thing left at home ("Otthonról hozzák") comes after all. */
async function bringAnyway(eventId: string, bundleIds: string[]) {
  if (!bundleIds.length) return;
  await db
    .update(schema.eventHomeGear)
    .set({ bring: true })
    .where(and(eq(schema.eventHomeGear.eventId, eventId), inArray(schema.eventHomeGear.bundleId, bundleIds)));
}

/** Take back someone's own way on one side: the flag and the own car it brought. */
async function clearOwnWay(eventId: string, personId: string, side: "there" | "back") {
  const [ep] = await db
    .select()
    .from(schema.eventPerson)
    .where(and(eq(schema.eventPerson.eventId, eventId), eq(schema.eventPerson.personId, personId)));
  const was = side === "there" ? ep?.thereStepId : ep?.backStepId;
  if (!ep || !was) return;
  await db.update(schema.eventPerson).set(side === "there" ? { thereStepId: null } : { backStepId: null }).where(eq(schema.eventPerson.id, ep.id));
  await db.delete(schema.eventCar).where(and(eq(schema.eventCar.stepId, was), eq(schema.eventCar.driverId, personId), eq(schema.eventCar.ownWay, true)));
}

/** A change of one person's way (not of the card's cars): recompute and log, the card stays mirrored. */
async function finishPersonOnly(eventId: string, summary: string, opts: { routes?: boolean } = {}) {
  await recomputeEvent(eventId, opts);
  const [ev] = await db.select({ title: schema.event.title }).from(schema.event).where(eq(schema.event.id, eventId));
  await logChange("event", eventId, `${ev?.title ?? ""} · ${summary}`);
  revalidatePath(`/esemenyek/${eventId}`);
  revalidatePath("/");
  return {};
}

async function stepRow(stepId: string) {
  const [s] = await db.select().from(schema.eventStep).where(eq(schema.eventStep.id, stepId));
  return s?.kind === "move" ? s : null;
}

async function carRow(eventCarId: string) {
  const [r] = await db
    .select({ ec: schema.eventCar, plate: schema.car.plate, ownerId: schema.car.ownerId, driverName: schema.person.name })
    .from(schema.eventCar)
    .leftJoin(schema.car, eq(schema.eventCar.carId, schema.car.id))
    .leftJoin(schema.person, eq(schema.eventCar.driverId, schema.person.id))
    .where(eq(schema.eventCar.id, eventCarId));
  if (!r) return null;
  return { ...r, name: r.plate ?? (r.driverName ? `${r.driverName} autója` : "autó") };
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

/** One entry point for every board change (forms and drag & drop). */
export async function boardAction(fd: FormData): Promise<{ error?: string }> {
  await requireAuth();
  const parsed = Op.safeParse(Object.fromEntries(fd.entries()));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Hibás művelet" };
  const op = parsed.data;

  let stepId: string;
  if ("stepId" in op) stepId = op.stepId;
  else if (op.op === "setStop") {
    const [seat] = await db
      .select({ stepId: schema.eventCar.stepId })
      .from(schema.eventSeat)
      .innerJoin(schema.eventCar, eq(schema.eventSeat.eventCarId, schema.eventCar.id))
      .where(eq(schema.eventSeat.id, op.seatId));
    if (!seat) return {};
    stepId = seat.stepId;
  } else {
    const r = await carRow(op.eventCarId);
    if (!r) return {};
    stepId = r.ec.stepId;
  }
  const step = await stepRow(stepId);
  if (!step) return { error: "Ismeretlen utazás" };
  const eventId = step.eventId;
  const where = step.label;
  const kind = moveType(step) ?? "band";
  // Someone's own car before the concert carries only them and their own things.
  const target = "eventCarId" in op && op.eventCarId && op.op !== "removeCar" ? op.eventCarId : null;
  if (target) {
    const [tc] = await db.select({ ownWay: schema.eventCar.ownWay, driverId: schema.eventCar.driverId }).from(schema.eventCar).where(eq(schema.eventCar.id, target));
    if (tc?.ownWay && directSide({ id: stepId, moveType: kind }, await stepsOf(eventId)) === "there") {
      return { error: "Ez az autó saját úton megy: más nem ül be, és cucc sem tehető bele." };
    }
  }
  let summary = "";
  /** Vehicle whose riders changed → pre-fill gear that is already in it / at a rider's home. */
  let touchedCar: string | null = null;

  switch (op.op) {
    case "bringHome": {
      const bring = op.bring === "1";
      await db
        .insert(schema.eventHomeGear)
        .values({ eventId, bundleId: op.bundleId, bring })
        .onConflictDoUpdate({ target: [schema.eventHomeGear.eventId, schema.eventHomeGear.bundleId], set: { bring } });
      if (!bring) {
        // Left at home: off every car of this event (Gyülekezés is rebuilt by the recompute).
        await db.delete(schema.eventBundle).where(and(eq(schema.eventBundle.eventId, eventId), eq(schema.eventBundle.bundleId, op.bundleId)));
      } else {
        // Brought: into the car its owner rides in on the first trip with gear.
        const cars = await db.select({ id: schema.eventCar.id }).from(schema.eventCar).where(eq(schema.eventCar.eventId, eventId));
        for (const c of cars) await autoAssignForCar(eventId, c.id);
      }
      const [b] = await db.select({ name: schema.bundle.name }).from(schema.bundle).where(eq(schema.bundle.id, op.bundleId));
      // Only the packing changes: no new routes.
      return finishPersonOnly(eventId, `${b?.name ?? "cucc"}: ${bring ? "jön" : "otthon marad"}`, { routes: false });
    }
    case "setOrigin": {
      const address = op.address || null;
      const located = op.lat != null && op.lng != null && !Number.isNaN(op.lat) && !Number.isNaN(op.lng);
      if (address && !located && hasGoogleKey()) return { error: "Válaszd ki a címet a javaslatok közül." };
      await db
        .update(schema.eventPerson)
        .set({ originAddress: address, originLat: address && located ? op.lat! : null, originLng: address && located ? op.lng! : null })
        .where(and(eq(schema.eventPerson.eventId, eventId), eq(schema.eventPerson.personId, op.personId)));
      // Picked up / dropped at that address from now on: a seat's own address on the way there /
      // home gives way to it.
      const homeMoves = (await db.select().from(schema.eventStep).where(eq(schema.eventStep.eventId, eventId))).filter((s) => {
        const t = moveType(s);
        return t === "gather" || t === "disperse";
      });
      if (homeMoves.length) {
        const carIds = (
          await db.select({ id: schema.eventCar.id }).from(schema.eventCar).where(inArray(schema.eventCar.stepId, homeMoves.map((s) => s.id)))
        ).map((c) => c.id);
        if (carIds.length) {
          await db
            .update(schema.eventSeat)
            .set({ stopAddress: null, stopLat: null, stopLng: null })
            .where(and(inArray(schema.eventSeat.eventCarId, carIds), eq(schema.eventSeat.personId, op.personId)));
        }
      }
      if (op.seatId) await db.update(schema.eventSeat).set({ stop: "home" }).where(eq(schema.eventSeat.id, op.seatId));
      // Not a change of the card itself (it stays mirrored): just the person's address.
      await recomputeEvent(eventId);
      const [ev] = await db.select({ title: schema.event.title }).from(schema.event).where(eq(schema.event.id, eventId));
      await logChange("event", eventId, `${ev?.title ?? ""} · ${await nameOf(op.personId)}: ${address ? `cím ezen az eseményen: ${address}` : "lakcímről"}`);
      revalidatePath(`/esemenyek/${eventId}`);
      revalidatePath("/");
      return {};
    }
    case "setOwnWay": {
      const { side, at, moves } = await ownWayCovers(eventId, stepId);
      const name = await nameOf(op.personId);
      if (!op.how) {
        const [ep] = await db
          .select()
          .from(schema.eventPerson)
          .where(and(eq(schema.eventPerson.eventId, eventId), eq(schema.eventPerson.personId, op.personId)));
        // Their own car here goes too, even if the way was set elsewhere.
        await db
          .delete(schema.eventCar)
          .where(and(eq(schema.eventCar.stepId, stepId), eq(schema.eventCar.driverId, op.personId), eq(schema.eventCar.ownWay, true)));
        if ((side === "there" ? ep?.thereStepId : ep?.backStepId) === stepId) await clearOwnWay(eventId, op.personId, side);
        return finishPersonOnly(eventId, `${name}: még nincs eldöntve`);
      }
      // Their car came to the event: it goes home with them, not on foot / by bike / by bus.
      if (op.how.startsWith("car:") && !(await carHere(eventId, stepId, op.personId, op.how.slice(4)))) return { error: NOT_HERE };
      if (side === "back" && !op.how.startsWith("car:") && (await carCame(eventId, op.personId, stepId))) {
        return { error: `${name} autója az eseményen van: haza is azzal megy.` };
      }
      // Off every car of the moves this covers (and any own way chosen elsewhere on this side).
      await clearOwnWay(eventId, op.personId, side);
      for (const m of moves) await removePersonFromMove(m.id, op.personId);
      await fillEmptyDrivers(stepId);
      const [what, carId] = op.how.split(":");
      await db
        .update(schema.eventPerson)
        .set({
          ...(side === "there" ? { thereStepId: stepId } : { backStepId: stepId }),
          // By car: the way lasts as long as their car is on that move (see ownWaysOf).
          travelMode: what === "car" ? "DRIVE" : (what as (typeof travelModes)[number]),
        })
        .where(and(eq(schema.eventPerson.eventId, eventId), eq(schema.eventPerson.personId, op.personId)));
      if (what === "car") {
        const [c] = await db.select().from(schema.car).where(eq(schema.car.id, carId));
        if (!c) return { error: "Ismeretlen autó" };
        // The car goes their own way with them: not with the team on this move.
        await db.delete(schema.eventCar).where(and(eq(schema.eventCar.stepId, stepId), eq(schema.eventCar.carId, carId)));
        const [{ n }] = await db.select({ n: count() }).from(schema.eventCar).where(eq(schema.eventCar.stepId, stepId));
        const [created] = await db
          .insert(schema.eventCar)
          .values({ eventId, stepId, carId, driverId: op.personId, ownWay: true, sort: n })
          .returning();
        touchedCar = created.id;
        summary = `${name}: saját úton, saját autóval (${c.plate})`;
        void at;
        break;
      }
      // Not a change of the card's cars (it stays mirrored): just how the person travels.
      return finishPersonOnly(eventId, `${name}: saját úton, ${travelModeLabel[what as (typeof travelModes)[number]].toLowerCase()}`);
    }
    case "mirror": {
      if (op.on === "1") {
        const steps = await db.select().from(schema.eventStep).where(eq(schema.eventStep.eventId, eventId)).orderBy(schema.eventStep.sort);
        const src = sourceMove(steps, stepId);
        if (!src) return { error: "Nincs mit tükrözni" };
        await db.update(schema.eventStep).set({ manifestOwn: false }).where(eq(schema.eventStep.id, stepId));
        await copyMove(eventId, src, step);
        summary = `tükrözi: „${src.label}”`;
      } else {
        await db.update(schema.eventStep).set({ manifestOwn: true }).where(eq(schema.eventStep.id, stepId));
        summary = "tükrözés kikapcsolva";
      }
      await recomputeEvent(eventId);
      const [ev] = await db.select({ title: schema.event.title }).from(schema.event).where(eq(schema.event.id, eventId));
      await logChange("event", eventId, `${ev?.title ?? ""} · ${where}: ${summary}`);
      revalidatePath(`/esemenyek/${eventId}`);
      revalidatePath("/");
      return {};
    }
    case "own": {
      if (step.manifestOwn) return {};
      await db.update(schema.eventStep).set({ manifestOwn: true }).where(eq(schema.eventStep.id, stepId));
      revalidatePath(`/esemenyek/${eventId}`);
      return {};
    }
    case "addCar": {
      const [{ n }] = await db.select({ n: count() }).from(schema.eventCar).where(eq(schema.eventCar.stepId, stepId));
      const [what, pickId] = op.pick.split(":");
      if (what === "car") {
        const [carInfo] = await db.select().from(schema.car).where(eq(schema.car.id, pickId));
        if (!carInfo) return { error: "Ismeretlen autó" };
        if (!(await carHere(eventId, stepId, carInfo.ownerId, carInfo.id))) return { error: NOT_HERE };
        // Owner drives by default, if they come to this event.
        const [owner] = await db
          .select()
          .from(schema.eventPerson)
          .where(and(eq(schema.eventPerson.eventId, eventId), eq(schema.eventPerson.personId, carInfo.ownerId), eq(schema.eventPerson.attending, true)));
        if (owner) await removePersonFromMove(stepId, carInfo.ownerId);
        const [inserted] = await db
          .insert(schema.eventCar)
          .values({ eventId, stepId, carId: pickId, driverId: owner ? carInfo.ownerId : null, sort: n })
          .onConflictDoNothing()
          .returning({ id: schema.eventCar.id });
        touchedCar = inserted?.id ?? null;
        summary = `${carInfo.plate} hozzáadva`;
      } else {
        const joined = await ensureAttending(eventId, pickId);
        await removePersonFromMove(stepId, pickId);
        const [inserted] = await db.insert(schema.eventCar).values({ eventId, stepId, carId: null, driverId: pickId, sort: n }).returning({ id: schema.eventCar.id });
        touchedCar = inserted.id;
        summary = `${await nameOf(pickId)} saját autóval${joined ? " · résztvevő lett" : ""}`;
      }
      break;
    }
    case "removeCar": {
      const r = await carRow(op.eventCarId);
      if (!r) return {};
      await db.delete(schema.eventCar).where(eq(schema.eventCar.id, op.eventCarId));
      summary = `${r.name} levéve`;
      break;
    }
    case "setDriver": {
      const r = await carRow(op.eventCarId);
      if (!r) return {};
      const joined = op.personId ? await ensureAttending(eventId, op.personId) : false;
      if (op.personId) await removePersonFromMove(stepId, op.personId);
      await db.update(schema.eventCar).set({ driverId: op.personId }).where(eq(schema.eventCar.id, op.eventCarId));
      touchedCar = op.eventCarId;
      summary = `${r.name} sofőr: ${await nameOf(op.personId)}${joined ? " · résztvevő lett" : ""}`;
      break;
    }
    case "placePerson": {
      await removePersonFromMove(stepId, op.personId);
      const name = await nameOf(op.personId);
      if (!op.eventCarId) {
        summary = `${name} kivéve az autóból`;
        break;
      }
      const r = await carRow(op.eventCarId);
      if (!r || r.ec.stepId !== stepId) return { error: "Ismeretlen autó" };
      // Going home, someone whose car came to the event rides in that car, not in another one.
      if (r.ownerId !== op.personId && (await ownWayCovers(eventId, stepId)).side === "back" && (await carCame(eventId, op.personId, stepId))) {
        return { error: `${name} autója az eseményen van: haza is azzal megy.` };
      }
      touchedCar = op.eventCarId;
      const joined = await ensureAttending(eventId, op.personId);
      if (op.role === "driver") {
        await db.update(schema.eventCar).set({ driverId: op.personId }).where(eq(schema.eventCar.id, op.eventCarId));
        summary = `${r.name} sofőr: ${name}`;
      } else {
        const [{ n }] = await db.select({ n: count() }).from(schema.eventSeat).where(eq(schema.eventSeat.eventCarId, op.eventCarId));
        // Getting there / going home: picked up / dropped at home by default.
        const stop = kind === "band" ? ("none" as const) : ("home" as const);
        await db.insert(schema.eventSeat).values({ eventCarId: op.eventCarId, personId: op.personId, stop, sort: n });
        summary = `${name} → ${r.name}`;
      }
      if (joined) summary += " · résztvevő lett";
      break;
    }
    case "arrangeCar": {
      const r = await carRow(op.eventCarId);
      if (!r || r.ec.stepId !== stepId) return { error: "Ismeretlen autó" };
      touchedCar = op.eventCarId;
      const order = [...new Set(op.personIds)];
      const [driverId, ...riders] = order;
      const seats = await db.select().from(schema.eventSeat).where(eq(schema.eventSeat.eventCarId, op.eventCarId));
      const joinedNames: string[] = [];
      // Newcomers leave their old car (or the pool) first.
      for (const pid of order) {
        if (pid === r.ec.driverId || seats.some((s) => s.personId === pid)) continue;
        await removePersonFromMove(stepId, pid);
        if (await ensureAttending(eventId, pid)) joinedNames.push(await nameOf(pid));
      }
      await db.update(schema.eventCar).set({ driverId }).where(eq(schema.eventCar.id, op.eventCarId));
      // Seats: the driver has none; riders keep theirs (and their pick-up choice), in the new order.
      const stop = kind === "band" ? ("none" as const) : ("home" as const);
      for (const s of seats) if (!riders.includes(s.personId)) await db.delete(schema.eventSeat).where(eq(schema.eventSeat.id, s.id));
      for (const [i, pid] of riders.entries()) {
        const seat = seats.find((s) => s.personId === pid);
        if (seat) await db.update(schema.eventSeat).set({ sort: i }).where(eq(schema.eventSeat.id, seat.id));
        else await db.insert(schema.eventSeat).values({ eventCarId: op.eventCarId, personId: pid, stop, sort: i });
      }
      const names = await Promise.all(order.map(nameOf));
      summary = `${r.name}: ${names[0]} vezet${names.length > 1 ? `, utasok: ${names.slice(1).join(", ")}` : ""}`;
      if (joinedNames.length) summary += ` · résztvevő lett: ${joinedNames.join(", ")}`;
      break;
    }
    case "placePeople": {
      const r = await carRow(op.eventCarId);
      if (!r || r.ec.stepId !== stepId) return { error: "Ismeretlen autó" };
      touchedCar = op.eventCarId;
      const [{ n }] = await db.select({ n: count() }).from(schema.eventSeat).where(eq(schema.eventSeat.eventCarId, op.eventCarId));
      const stop = kind === "band" ? ("none" as const) : ("home" as const);
      const names: string[] = [];
      for (const [i, personId] of op.personIds.entries()) {
        await removePersonFromMove(stepId, personId);
        const joined = await ensureAttending(eventId, personId);
        await db.insert(schema.eventSeat).values({ eventCarId: op.eventCarId, personId, stop, sort: n + i });
        names.push(`${await nameOf(personId)}${joined ? " (résztvevő lett)" : ""}`);
      }
      summary = `${names.join(", ")} → ${r.name}`;
      break;
    }
    case "placeBundles": {
      const r = await carRow(op.eventCarId);
      if (!r || r.ec.stepId !== stepId) return { error: "Ismeretlen autó" };
      if (!r.ec.carId) return { error: "Cuccot csak rendszámos autóba lehet tenni" };
      const names: string[] = [];
      await bringAnyway(eventId, op.bundleIds);
      for (const bundleId of op.bundleIds) {
        await db.delete(schema.eventBundle).where(and(eq(schema.eventBundle.stepId, stepId), eq(schema.eventBundle.bundleId, bundleId)));
        await db.insert(schema.eventBundle).values({ eventId, stepId, bundleId, eventCarId: op.eventCarId });
        const [b] = await db.select({ name: schema.bundle.name }).from(schema.bundle).where(eq(schema.bundle.id, bundleId));
        names.push(b?.name ?? "?");
      }
      summary = `${names.join(", ")} → ${r.name}`;
      break;
    }
    case "setStop": {
      const [seat] = await db.select().from(schema.eventSeat).where(eq(schema.eventSeat.id, op.seatId));
      if (!seat) return {};
      const address = op.stop !== "none" && op.stopAddress ? op.stopAddress : null;
      const located = op.stopLat != null && op.stopLng != null && !Number.isNaN(op.stopLat) && !Number.isNaN(op.stopLng);
      // With Google on, only a suggested address (with coordinates) can be routed to.
      if (address && !located && hasGoogleKey()) return { error: "Válaszd ki a címet a javaslatok közül." };
      const same = seat.stop === op.stop && (seat.stopAddress ?? null) === address;
      if (same) return {};
      await db
        .update(schema.eventSeat)
        .set({ stop: op.stop, stopAddress: address, stopLat: address && located ? op.stopLat! : null, stopLng: address && located ? op.stopLng! : null })
        .where(eq(schema.eventSeat.id, op.seatId));
      const labels = stopLabel[kind] as Record<string, string>;
      summary = `${await nameOf(seat.personId)}: ${address ?? labels[op.stop] ?? op.stop}`;
      break;
    }
    case "placeBundle": {
      await db.delete(schema.eventBundle).where(and(eq(schema.eventBundle.stepId, stepId), eq(schema.eventBundle.bundleId, op.bundleId)));
      const [b] = await db.select({ name: schema.bundle.name }).from(schema.bundle).where(eq(schema.bundle.id, op.bundleId));
      if (op.eventCarId) {
        const r = await carRow(op.eventCarId);
        if (!r || r.ec.stepId !== stepId) return { error: "Ismeretlen autó" };
        if (!r.ec.carId) return { error: "Cuccot csak rendszámos autóba lehet tenni" };
        await bringAnyway(eventId, [op.bundleId]);
        await db.insert(schema.eventBundle).values({ eventId, stepId, bundleId: op.bundleId, eventCarId: op.eventCarId });
        summary = `${b?.name ?? "?"} → ${r.name}`;
      } else summary = `${b?.name ?? "?"} kivéve`;
      break;
    }
    case "clearMove": {
      await db.delete(schema.eventCar).where(eq(schema.eventCar.stepId, stepId));
      await db.delete(schema.eventBundle).where(eq(schema.eventBundle.stepId, stepId));
      summary = "újrakezdve üresen";
      break;
    }
  }

  // The first person in a car drives: a car that lost its driver gets its first passenger.
  await fillEmptyDrivers(stepId);
  // Someone put into a car here is with the team on this move: an own way that covered it is off.
  if (op.op !== "setOwnWay") {
    const steps = await stepsOf(eventId);
    const at = (id: string | null) => (id ? steps.findIndex((s) => s.id === id) : -1);
    const side = directSide({ id: stepId, moveType: kind }, steps);
    const inCars = await db
      .select({ driverId: schema.eventCar.driverId, personId: schema.eventSeat.personId, ownWay: schema.eventCar.ownWay })
      .from(schema.eventCar)
      .leftJoin(schema.eventSeat, eq(schema.eventSeat.eventCarId, schema.eventCar.id))
      .where(eq(schema.eventCar.stepId, stepId));
    const ids = [...new Set(inCars.flatMap((r) => (r.ownWay ? [r.personId] : [r.driverId, r.personId])).filter((x): x is string => Boolean(x)))];
    if (ids.length) {
      const eps = await db
        .select()
        .from(schema.eventPerson)
        .where(and(eq(schema.eventPerson.eventId, eventId), inArray(schema.eventPerson.personId, ids)));
      for (const ep of eps) {
        const own = side === "there" ? ep.thereStepId : ep.backStepId;
        if (own && (side === "there" ? at(stepId) <= at(own) : at(stepId) >= at(own))) await clearOwnWay(eventId, ep.personId, side);
      }
    }
  }
  // Any change makes the move its own: it no longer follows the move it was copied from.
  if (!step.manifestOwn) await db.update(schema.eventStep).set({ manifestOwn: true }).where(eq(schema.eventStep.id, stepId));
  if (touchedCar) {
    const added = await autoAssignForCar(eventId, touchedCar);
    if (added.length) summary += ` (+${added.length} cucc automatikusan)`;
  }

  // Gear alone never changes a travel time: then no route is asked for.
  const gearOnly = (op.op === "placeBundle" || op.op === "placeBundles") && !touchedCar;
  await recomputeEvent(eventId, { routes: !gearOnly });
  const [ev] = await db.select({ title: schema.event.title }).from(schema.event).where(eq(schema.event.id, eventId));
  await logChange("event", eventId, `${ev?.title ?? ""} · ${where}: ${summary}`);
  revalidatePath(`/esemenyek/${eventId}`);
  revalidatePath("/");
  return {};
}

/** Form-compatible wrapper (no return value) for plain <form action>. */
export async function boardFormAction(fd: FormData) {
  await boardAction(fd);
}
