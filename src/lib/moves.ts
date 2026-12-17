// Pure: who travels how in each move, and when. Unit-tested in moves.test.ts.
//
// Every move step has vehicles (a registered car, or someone's own car without a plate) with a
// driver and riders. People in no vehicle of a gather / disperse move travel on their own.
// - gather:   vehicles and self-travellers have to ARRIVE by the move's start (minus the arrival
//             buffer); pickups at riders' homes happen on the way. People going straight to the
//             venue arrive there for the first step after the outbound band move instead.
// - band:     everyone leaves together at the move's start; "enroute" riders join/leave on the way.
// - disperse: everyone LEAVES at the move's start; drop-offs at riders' homes on the way.
//             People who went straight to the venue leave from there when the band leaves.
import { activeSteps, outboundMove, returnMove, type ComputedStep } from "./timeline";

export type SeatStop = "none" | "home" | "enroute";
export type PlanSeat = { personId: string; stop: SeatStop; offsetMin: number | null };
export type PlanVehicle = {
  id: string;
  stepId: string;
  carId: string | null;
  driverId: string | null;
  /** Minutes from the vehicle's start to its end, through its stops. */
  routeMin: number | null;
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

/** When people going straight to the venue have to be there: the first step after the outbound move. */
export function directArrival(steps: ComputedStep[]): Date | null {
  const act = activeSteps(steps);
  const out = outboundMove(steps);
  if (out) {
    const i = act.indexOf(out);
    return act[i + 1]?.start ?? out.end;
  }
  return act.find((s) => s.kind === "soundcheck" || s.kind === "show")?.start ?? null;
}

/** When people who came straight to the venue leave it: when the band leaves, else after the show. */
export function directDeparture(steps: ComputedStep[]): Date | null {
  return returnMove(steps)?.start ?? activeSteps(steps).find((s) => s.kind === "show")?.end ?? null;
}

/**
 * Which "straight to / from the venue" setting a move looks at: the way there (gathering, trips
 * before the concert) or the way back (trips after it, going home).
 */
export function directSide(step: Pick<ComputedStep, "id" | "moveType">, steps: Pick<ComputedStep, "id" | "kind">[]): "there" | "back" {
  if (step.moveType === "gather") return "there";
  if (step.moveType === "disperse") return "back";
  const show = steps.findIndex((s) => s.kind === "show");
  return show >= 0 && steps.findIndex((s) => s.id === step.id) > show ? "back" : "there";
}
export const directOn = (ep: { goesDirect: boolean; homeDirect: boolean }, side: "there" | "back") => (side === "there" ? ep.goesDirect : ep.homeDirect);

/** The moment a gather move's people have to be at its destination. */
export function gatherDeadline(step: ComputedStep, steps: ComputedStep[], direct: boolean, arrivalBufferMin: number) {
  const at = direct ? directArrival(steps) : step.start;
  return add(at, at ? -arrivalBufferMin : null);
}

/** Start of the trip for a disperse move (direct people leave from the venue). */
export function disperseStart(step: ComputedStep, steps: ComputedStep[], direct: boolean) {
  return direct ? directDeparture(steps) : step.start;
}

export function scheduleVehicle(
  v: PlanVehicle,
  step: ComputedStep,
  steps: ComputedStep[],
  arrivalBufferMin: number,
  isDirect: (personId: string | null) => boolean,
): VehicleSchedule {
  const direct = step.moveType !== "band" && isDirect(v.driverId);
  const stops = (start: Date | null) =>
    v.seats.map((s) => ({ personId: s.personId, stop: s.stop, at: s.stop === "none" ? start : add(start, s.offsetMin) }));
  if (step.moveType === "gather") {
    const end = gatherDeadline(step, steps, direct, arrivalBufferMin);
    const start = add(end, v.routeMin == null ? null : -v.routeMin);
    return { start, end, direct, stops: stops(start) };
  }
  const start = step.moveType === "disperse" ? disperseStart(step, steps, direct) : step.start;
  const end = step.moveType === "band" ? (step.end ?? add(start, v.routeMin)) : add(start, v.routeMin);
  return { start, end, direct, stops: stops(start) };
}

/**
 * Each person's part in one move. `travelMin` is their own travel time for this move (self-travellers).
 * People going straight to the venue are "away" on band moves.
 */
export function movePlans(
  step: ComputedStep,
  steps: ComputedStep[],
  vehicles: PlanVehicle[],
  people: { personId: string; goesDirect: boolean; travelMin: number | null }[],
  arrivalBufferMin: number,
): Map<string, PersonMovePlan> {
  const isDirect = (pid: string | null) => Boolean(pid && people.find((p) => p.personId === pid)?.goesDirect);
  const plans = new Map<string, PersonMovePlan>();
  for (const v of vehicles.filter((x) => x.stepId === step.id)) {
    const sched = scheduleVehicle(v, step, steps, arrivalBufferMin, isDirect);
    if (v.driverId) plans.set(v.driverId, { kind: "driver", vehicleId: v.id, start: sched.start, end: sched.end });
    for (const s of v.seats) {
      const at = sched.stops.find((x) => x.personId === s.personId)?.at ?? null;
      // Dropped at home (or wherever they get out): that is when they are there.
      plans.set(s.personId, { kind: "rider", vehicleId: v.id, driverId: v.driverId, stop: s.stop, at, end: s.stop === "none" ? sched.end : at });
    }
  }
  for (const p of people) {
    if (plans.has(p.personId)) continue;
    if (step.moveType === "band") {
      plans.set(p.personId, p.goesDirect ? { kind: "away" } : { kind: "self", start: step.start, end: step.end, travelMin: null });
    } else if (step.moveType === "gather") {
      const end = gatherDeadline(step, steps, p.goesDirect, arrivalBufferMin);
      plans.set(p.personId, { kind: "self", start: add(end, p.travelMin == null ? null : -p.travelMin), end, travelMin: p.travelMin });
    } else {
      const start = disperseStart(step, steps, p.goesDirect);
      plans.set(p.personId, { kind: "self", start, end: add(start, p.travelMin), travelMin: p.travelMin });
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
