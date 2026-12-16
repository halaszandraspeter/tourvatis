// Pure gear-location logic. Unit-tested in gear.test.ts.
import { activeSteps, carriesGear, type ComputedStep } from "./timeline";

export type Loc =
  | { type: "practice_room" }
  | { type: "car"; carId: string }
  | { type: "person_home"; personId: string };

export type Move = {
  bundleId: string;
  at: Date;
  to: Loc;
  eventId: string | null;
  note: string | null;
};

export const sameLoc = (a: Loc, b: Loc) =>
  a.type === b.type &&
  (a.type !== "car" || a.carId === (b as { carId: string }).carId) &&
  (a.type !== "person_home" || a.personId === (b as { personId: string }).personId);

export function locFromRow(r: { toType: string; toCarId: string | null; toPersonId: string | null }): Loc | null {
  if (r.toType === "practice_room") return { type: "practice_room" };
  if (r.toType === "car") return r.toCarId ? { type: "car", carId: r.toCarId } : null;
  if (r.toType === "person_home") return r.toPersonId ? { type: "person_home", personId: r.toPersonId } : null;
  return null;
}

export function locToRow(l: Loc) {
  return {
    toType: l.type,
    toCarId: l.type === "car" ? l.carId : null,
    toPersonId: l.type === "person_home" ? l.personId : null,
  };
}

/** When gear goes into the cars of a move: the pack step right before it, the pre-load slot, or the move's start. */
function loadAt(steps: ComputedStep[], move: ComputedStep, preloadStart: Date | null): Date | null {
  const act = activeSteps(steps);
  const i = act.indexOf(move);
  const prev = act[i - 1];
  if (prev?.kind === "pack") return prev.start;
  const firstBand = act.find((s) => s.moveType === "band");
  if (preloadStart && move === firstBand) return preloadStart;
  return move.start;
}

/** When gear comes out of the cars after a move: the pack step right after it, else the move's end. */
function unloadAt(steps: ComputedStep[], move: ComputedStep): Date | null {
  const act = activeSteps(steps);
  const next = act[act.indexOf(move) + 1];
  return next?.kind === "pack" ? next.start : move.end;
}

/** When this event first puts gear into the cars (for projecting where gear is before it). */
export function loadTime(steps: ComputedStep[], preloadStart: Date | null, gearMoves?: Set<string>): Date | null {
  const first = activeSteps(steps).find((s) => carriesGear(s) && (!gearMoves || gearMoves.has(s.id)));
  if (first) return loadAt(steps, first, preloadStart);
  return preloadStart ?? activeSteps(steps)[0]?.start ?? null;
}

export type EventGearInput = {
  eventId: string;
  steps: ComputedStep[];
  preloadStart: Date | null;
  /** move stepId → (bundleId → master carId) */
  byMove: Map<string, Map<string, string>>;
  /** Where each bundle lives (practice room or a member's home). */
  home: Map<string, Loc>;
};

/**
 * Moves implied by one event, move by move:
 * - before a move carrying gear: into its car (at the pack step before it, or the pre-load slot),
 * - after a move ending at the practice room or at homes: back where it lives (at the pack step after it).
 * Moves to the venue (or a skipped return on "continue" days) leave it in the car.
 * Gear put on a car when going home stays in that car after the event.
 */
export function eventMoves(e: EventGearInput): Move[] {
  const moves: Move[] = [];
  const inCar = new Map<string, string>();
  for (const step of activeSteps(e.steps)) {
    const cars = e.byMove.get(step.id);
    // Going home: gear put on a car here stays in it (ready for the next event).
    if (step.moveType === "disperse") {
      if (!cars?.size || !step.start) continue;
      for (const [bundleId, carId] of cars) {
        moves.push({ bundleId, at: step.start, to: { type: "car", carId }, eventId: e.eventId, note: "Az autóban marad" });
      }
      continue;
    }
    // Getting there: people bring their home belongings in the car they ride in.
    if (step.moveType === "gather") {
      if (!cars?.size || !step.start) continue;
      for (const [bundleId, carId] of cars) {
        moves.push({ bundleId, at: step.start, to: { type: "car", carId }, eventId: e.eventId, note: "Otthonról hozza" });
        inCar.set(bundleId, carId);
      }
      continue;
    }
    if (!cars?.size || !carriesGear(step)) continue;
    const load = loadAt(e.steps, step, e.preloadStart);
    if (load) {
      for (const [bundleId, carId] of cars) {
        if (inCar.get(bundleId) === carId) continue;
        const note = inCar.has(bundleId) ? "Átpakolás" : e.preloadStart && load === e.preloadStart ? "Előpakolás" : "Bepakolás";
        moves.push({ bundleId, at: load, to: { type: "car", carId }, eventId: e.eventId, note });
        inCar.set(bundleId, carId);
      }
    }
    if (step.moveTo === "practice_room" || step.moveTo === "homes") {
      const unload = unloadAt(e.steps, step);
      if (!unload) continue;
      for (const bundleId of cars.keys()) {
        const home = e.home.get(bundleId) ?? { type: "practice_room" as const };
        moves.push({ bundleId, at: unload, to: home, eventId: e.eventId, note: "Kipakolás" });
        inCar.delete(bundleId);
      }
    }
  }
  return moves;
}

/**
 * Where a bundle is at `time`: the latest move at or before it (strictly before when `strict`),
 * ignoring moves of `excludeEventId` (an event's own plan must not influence its own pre-fill).
 */
export function locationAt(
  bundleId: string,
  moves: { bundleId: string; at: Date; to: Loc | null; eventId: string | null }[],
  home: Loc,
  time: Date,
  opts: { strict?: boolean; excludeEventId?: string } = {},
): Loc {
  let best: { at: Date; to: Loc } | null = null;
  for (const m of moves) {
    if (m.bundleId !== bundleId || !m.to) continue;
    if (opts.excludeEventId && m.eventId === opts.excludeEventId) continue;
    const t = m.at.getTime();
    if (opts.strict ? t >= time.getTime() : t > time.getTime()) continue;
    if (!best || t >= best.at.getTime()) best = { at: m.at, to: m.to };
  }
  return best?.to ?? home;
}
