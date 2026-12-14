// Pure gear-location logic. Unit-tested in gear.test.ts.
import type { ComputedStep } from "./timeline";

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

const active = (steps: ComputedStep[], kind: string) => steps.find((s) => s.kind === kind && s.skipReason === null);

/** When gear goes into the cars: the pre-load slot, else the load step, else the first active step. */
export function loadTime(steps: ComputedStep[], preloadStart: Date | null): Date | null {
  return preloadStart ?? active(steps, "load")?.start ?? steps.find((s) => s.start && s.skipReason === null)?.start ?? null;
}

export type EventGearInput = {
  eventId: string;
  steps: ComputedStep[];
  preloadStart: Date | null;
  endMode: "return" | "continue";
  /** bundleId → carId (master car id) on the outbound / return board. */
  outCar: Map<string, string>;
  backCar: Map<string, string>;
  /** Where each bundle lives (practice room or a member's home). */
  home: Map<string, Loc>;
};

/**
 * Moves implied by one event:
 * - load (or pre-load): into the outbound car,
 * - load-out at the venue: into the return car (if it changes car),
 * - unload at the practice room: back home. Skipped unload or "continue" → it stays in the car.
 */
export function eventMoves(e: EventGearInput): Move[] {
  const moves: Move[] = [];
  const load = loadTime(e.steps, e.preloadStart);
  if (load) {
    for (const [bundleId, carId] of e.outCar) {
      moves.push({ bundleId, at: load, to: { type: "car", carId }, eventId: e.eventId, note: e.preloadStart ? "Előpakolás" : "Bepakolás" });
    }
  }
  if (e.endMode === "continue") return moves;

  const loadOut = active(e.steps, "load_out")?.start ?? null;
  if (loadOut) {
    for (const [bundleId, carId] of e.backCar) {
      if (e.outCar.get(bundleId) !== carId) {
        moves.push({ bundleId, at: loadOut, to: { type: "car", carId }, eventId: e.eventId, note: "Bontás" });
      }
    }
  }
  const unload = active(e.steps, "unload")?.start ?? null;
  if (unload) {
    for (const bundleId of e.backCar.keys()) {
      const home = e.home.get(bundleId) ?? { type: "practice_room" as const };
      moves.push({ bundleId, at: unload, to: home, eventId: e.eventId, note: "Kipakolás" });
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
