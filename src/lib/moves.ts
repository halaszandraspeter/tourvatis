// Pure: who travels how in each move, and when. Unit-tested in moves.test.ts.
//
// Every move step has vehicles (registered cars) with a driver and riders. On each move a person
// is with the team (in a car, or not placed yet), goes their own way on this move, or is away.
// "Own way" before the concert: from home to this move's destination, alone (on foot, by bike,
// by public transport, or in their own car that carries only their own things); the moves before
// it don't count on them. After the concert: from this move's start home, alone (their own car
// may take people and gear along); the moves after it don't count on them (or on that load).
// - gather:   vehicles and own-way people ARRIVE by the move's start (minus the arrival buffer);
//             pickups at riders' homes happen on the way.
// - band:     the team leaves together at the move's start; "enroute" riders join/leave on the way.
//             Own way before the concert: arrive by the move's end; after it: leave at its start.
// - disperse: everyone LEAVES at the move's start; drop-offs at riders' homes on the way.
import type { ComputedStep } from "./timeline";

export type SeatStop = "none" | "home" | "enroute";
export type PlanSeat = { personId: string; stop: SeatStop; offsetMin: number | null };
export type PlanVehicle = {
  id: string;
  stepId: string;
  carId: string | null;
  driverId: string | null;
  /** Minutes from the vehicle's start to its end, through its stops. */
  routeMin: number | null;
  /** someone's own car on their own way (see the top of this file) */
  ownWay?: boolean;
  seats: PlanSeat[];
};

export type StopTime = { personId: string; stop: SeatStop; at: Date | null };
export type VehicleSchedule = { start: Date | null; end: Date | null; stops: StopTime[]; direct: boolean };

export type PersonMovePlan =
  | { kind: "driver"; vehicleId: string; start: Date | null; end: Date | null }
  | { kind: "rider"; vehicleId: string; driverId: string | null; stop: SeatStop; at: Date | null; end: Date | null }
  | { kind: "self"; start: Date | null; end: Date | null; travelMin: number | null }
  | { kind: "away" };

const add = (d: Date | null | undefined, min: number | null | undefined) =>
  d && min != null ? new Date(d.getTime() + min * 60_000) : null;

/**
 * Which side of the concert a move is on: the way there (gathering, moves before the concert) or
 * the way back (moves after it, going home). "Own way" means something different on each.
 */
export function directSide(step: Pick<ComputedStep, "id" | "moveType">, steps: Pick<ComputedStep, "id" | "kind">[]): "there" | "back" {
  if (step.moveType === "gather") return "there";
  if (step.moveType === "disperse") return "back";
  const show = steps.findIndex((s) => s.kind === "show");
  return show >= 0 && steps.findIndex((s) => s.id === step.id) > show ? "back" : "there";
}

/**
 * On one move: with the team, going their own way on this very move, or not counted on at all
 * (they go their own way on a later move before the concert / went on an earlier one after it).
 */
export type MoveStatus = "team" | "own" | "away";

/** Which status someone has on a move, given the move they go their own way on (per side). */
export function moveStatus(
  step: Pick<ComputedStep, "id" | "moveType">,
  steps: Pick<ComputedStep, "id" | "kind">[],
  own: { thereStepId: string | null; backStepId: string | null },
): MoveStatus {
  const side = directSide(step, steps);
  const at = (id: string) => steps.findIndex((s) => s.id === id);
  const mine = at(step.id);
  const ownId = side === "there" ? own.thereStepId : own.backStepId;
  if (!ownId || at(ownId) < 0) return "team";
  if (ownId === step.id) return "own";
  // Before the concert they join at the destination of their own-way move; after it they leave at its start.
  return side === "there" ? (mine < at(ownId) ? "away" : "team") : mine > at(ownId) ? "away" : "team";
}

/**
 * Everyone's status on every move. Riders of someone's own car after the concert went home with
 * it: the moves after that don't count on them either.
 */
export function statusFinder(
  steps: Pick<ComputedStep, "id" | "kind" | "moveType">[],
  people: { personId: string; thereStepId: string | null; backStepId: string | null }[],
  vehicles: Pick<PlanVehicle, "stepId" | "driverId" | "ownWay" | "seats">[],
) {
  const at = (id: string) => steps.findIndex((s) => s.id === id);
  const back = new Map<string, string>();
  for (const v of vehicles) {
    const st = steps.find((s) => s.id === v.stepId);
    if (!st || directSide(st, steps) !== "back") continue;
    // Riding home in someone's own car, or dropped off at home on the way back with the band.
    for (const seat of v.seats.filter((x) => v.ownWay || (st.moveType === "band" && x.stop === "enroute"))) {
      const was = back.get(seat.personId);
      if (!was || at(v.stepId) < at(was)) back.set(seat.personId, v.stepId);
    }
  }
  const byId = new Map(people.map((p) => [p.personId, p]));
  return (step: Pick<ComputedStep, "id" | "moveType">, personId: string): MoveStatus => {
    const p = byId.get(personId);
    const rode = back.get(personId);
    const own = { thereStepId: p?.thereStepId ?? null, backStepId: p?.backStepId ?? null };
    // Their own way home counts; else the own car they rode home in (they're in it there, not "own").
    if (!own.backStepId && rode) {
      if (step.id === rode) return "team";
      own.backStepId = rode;
    }
    return moveStatus(step, steps, own);
  };
}

/**
 * Someone's own ways as they really are: one by car needs their own car on that move (without it,
 * e.g. once the car was taken off, the way isn't set up any more).
 */
export function ownWaysOf(
  p: { personId: string; thereStepId: string | null; backStepId: string | null; mode: string | null },
  vehicles: Pick<PlanVehicle, "stepId" | "driverId" | "ownWay">[],
) {
  const byCar = p.mode === "DRIVE" || p.mode === "TWO_WHEELER";
  const real = (stepId: string | null) =>
    stepId && (!byCar || vehicles.some((v) => v.ownWay && v.driverId === p.personId && v.stepId === stepId)) ? stepId : null;
  return { personId: p.personId, thereStepId: real(p.thereStepId), backStepId: real(p.backStepId) };
}

/**
 * Whether someone's own car is where they are when a move starts: before they've travelled at all
 * it's at home with them; after that only if it came along on the move before (someone who was
 * taken somewhere, or went their own way without it, left it behind).
 */
export function carAtHand(
  steps: Pick<ComputedStep, "id" | "kind" | "skipReason" | "moveType">[],
  vehicles: Pick<PlanVehicle, "stepId" | "carId" | "driverId" | "seats">[],
  statusOf: (step: Pick<ComputedStep, "id" | "moveType">, personId: string) => MoveStatus,
) {
  const moves = steps.filter((s) => s.kind === "move" && s.skipReason === null);
  const rides = (stepId: string, personId: string) =>
    vehicles.some((v) => v.stepId === stepId && (v.driverId === personId || v.seats.some((x) => x.personId === personId)));
  return (stepId: string, personId: string, carId: string) => {
    const i = moves.findIndex((m) => m.id === stepId);
    if (i <= 0) return true;
    const earlier = moves.slice(0, i);
    const travelled = earlier.some((m) => rides(m.id, personId) || statusOf(m, personId) === "own");
    if (!travelled) return true;
    const prev = earlier.at(-1)!;
    return vehicles.some((v) => v.stepId === prev.id && v.carId === carId);
  };
}

/** Own way before the concert: when they have to be at the move's destination. */
export function ownDeadline(step: ComputedStep, arrivalBufferMin: number) {
  const at = step.moveType === "gather" ? step.start : (step.end ?? step.start);
  return add(at, at ? -arrivalBufferMin : null);
}

/** The moment a gather move's people have to be at its destination. */
export function gatherDeadline(step: ComputedStep, arrivalBufferMin: number) {
  return add(step.start, step.start ? -arrivalBufferMin : null);
}

/**
 * A vehicle's start, end and stops. Gathering, and an own-way car before the concert: arrive by
 * the deadline. Otherwise: leave at the move's start.
 */
export function scheduleVehicle(v: PlanVehicle, step: ComputedStep, side: "there" | "back", arrivalBufferMin: number): VehicleSchedule {
  const stops = (start: Date | null) =>
    v.seats.map((s) => ({ personId: s.personId, stop: s.stop, at: s.stop === "none" ? start : add(start, s.offsetMin) }));
  if (step.moveType === "gather" || (v.ownWay && side === "there")) {
    const end = v.ownWay ? ownDeadline(step, arrivalBufferMin) : gatherDeadline(step, arrivalBufferMin);
    const start = add(end, v.routeMin == null ? null : -v.routeMin);
    return { start, end, direct: Boolean(v.ownWay), stops: stops(start) };
  }
  const start = step.start;
  const end = step.moveType === "band" && !v.ownWay ? (step.end ?? add(start, v.routeMin)) : add(start, v.routeMin);
  return { start, end, direct: Boolean(v.ownWay), stops: stops(start) };
}

/**
 * Each person's part in one move. `travelMin` is their own travel time for this move (own way).
 */
export function movePlans(
  step: ComputedStep,
  steps: ComputedStep[],
  vehicles: PlanVehicle[],
  people: { personId: string; status: MoveStatus; travelMin: number | null }[],
  arrivalBufferMin: number,
): Map<string, PersonMovePlan> {
  const side = directSide(step, steps);
  const plans = new Map<string, PersonMovePlan>();
  for (const v of vehicles.filter((x) => x.stepId === step.id)) {
    const sched = scheduleVehicle(v, step, side, arrivalBufferMin);
    if (v.driverId) plans.set(v.driverId, { kind: "driver", vehicleId: v.id, start: sched.start, end: sched.end });
    for (const s of v.seats) {
      const at = sched.stops.find((x) => x.personId === s.personId)?.at ?? null;
      // Dropped at home (or wherever they get out): that is when they are there.
      plans.set(s.personId, { kind: "rider", vehicleId: v.id, driverId: v.driverId, stop: s.stop, at, end: s.stop === "none" ? sched.end : at });
    }
  }
  for (const p of people) {
    if (plans.has(p.personId)) continue;
    if (p.status === "away") plans.set(p.personId, { kind: "away" });
    else if (p.status === "own" && side === "there") {
      const end = ownDeadline(step, arrivalBufferMin);
      plans.set(p.personId, { kind: "self", start: add(end, p.travelMin == null ? null : -p.travelMin), end, travelMin: p.travelMin });
    } else if (p.status === "own") {
      plans.set(p.personId, { kind: "self", start: step.start, end: add(step.start, p.travelMin), travelMin: p.travelMin });
    } else {
      // With the team but in no car yet: nothing to time.
      plans.set(p.personId, { kind: "self", start: step.start, end: step.end, travelMin: null });
    }
  }
  return plans;
}

/** Band move minutes = the longest car route through en-route stops, never shorter than the plain route. */
export function bandMoveMinutes(baseline: number | null, vehicles: PlanVehicle[]): number | null {
  const routes = vehicles.filter((v) => v.seats.some((s) => s.stop === "enroute") && v.routeMin != null).map((v) => v.routeMin!);
  if (baseline == null && !routes.length) return null;
  return Math.max(baseline ?? 0, ...routes);
}

/** Leave-home time from a gather plan, home-arrival time from a disperse plan. */
export function leaveTime(plan: PersonMovePlan | undefined): Date | null {
  if (!plan) return null;
  if (plan.kind === "driver" || plan.kind === "self") return plan.start;
  if (plan.kind === "rider") return plan.at;
  return null;
}
export function homeTime(plan: PersonMovePlan | undefined): Date | null {
  if (!plan) return null;
  if (plan.kind === "driver" || plan.kind === "self") return plan.end;
  if (plan.kind === "rider") return plan.end;
  return null;
}
