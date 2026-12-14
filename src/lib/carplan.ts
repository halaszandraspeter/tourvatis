// Pure: per-car schedules and per-person plans from the timeline + stored route minutes.
// Unit-tested in carplan.test.ts.
import { arriveBy, personalTarget, type PersonalTarget } from "./personal";
import type { ComputedStep } from "./timeline";

export type Leg = "out" | "back";
export type SeatStop = "none" | "home" | "enroute";

export type PlanSeat = { personId: string; stop: SeatStop; offsetMin: number | null };
export type PlanCar = {
  id: string;
  leg: Leg;
  driverId: string | null;
  /** Driver goes straight to the venue (outbound) / straight home from the venue (return). */
  direct: boolean;
  segAMin: number | null;
  segBMin: number | null;
  seats: PlanSeat[];
};

export type StopTime = { personId: string; stop: SeatStop; at: Date | null };
export type CarSchedule = {
  carId: string;
  /** Outbound: when the driver leaves their origin. Return: when the car leaves the venue. */
  start: Date | null;
  /** Outbound: arrival at the practice room (non-direct) or venue (direct). Return: arrival at the driver's home. */
  end: Date | null;
  practiceRoomAt: Date | null;
  stops: StopTime[];
};

export type PersonPlan =
  | { kind: "driver"; carId: string; leaveAt: Date | null; target: PersonalTarget | null }
  | { kind: "pickup"; carId: string; driverId: string | null; readyAt: Date | null }
  | { kind: "passenger"; carId: string } // boards at the practice room → travels there on their own
  | { kind: "self" };

const add = (d: Date | null, min: number | null | undefined) =>
  d && min != null ? new Date(d.getTime() + min * 60_000) : null;

function stepStart(steps: ComputedStep[], kind: string) {
  return steps.find((s) => s.kind === kind && s.skipReason === null)?.start ?? null;
}

/** The last moment of the band day: start of "finish", else end of the last active step. */
function dayEnd(steps: ComputedStep[]) {
  const finish = stepStart(steps, "finish");
  if (finish) return finish;
  const active = steps.filter((s) => s.end && s.skipReason === null);
  return active.at(-1)?.end ?? null;
}

export function scheduleCar(car: PlanCar, steps: ComputedStep[], arrivalBufferMin: number): CarSchedule {
  const stopsOf = (which: SeatStop[]) => car.seats.filter((s) => which.includes(s.stop));

  if (car.leg === "out") {
    if (car.direct) {
      const target = personalTarget(steps, true);
      const end = target ? arriveBy(target, arrivalBufferMin) : null;
      const start = add(end, car.segAMin == null ? null : -car.segAMin);
      return {
        carId: car.id,
        start,
        end,
        practiceRoomAt: null,
        stops: stopsOf(["home", "enroute"]).map((s) => ({ personId: s.personId, stop: s.stop, at: add(start, s.offsetMin) })),
      };
    }
    const target = personalTarget(steps, false);
    const practiceRoomAt = target ? arriveBy(target, arrivalBufferMin) : null;
    const start = add(practiceRoomAt, car.segAMin == null ? null : -car.segAMin);
    const driveStart = stepStart(steps, "drive_out");
    return {
      carId: car.id,
      start,
      end: practiceRoomAt,
      practiceRoomAt,
      stops: [
        ...stopsOf(["home"]).map((s) => ({ personId: s.personId, stop: s.stop, at: add(start, s.offsetMin) })),
        ...stopsOf(["enroute"]).map((s) => ({ personId: s.personId, stop: s.stop, at: add(driveStart, s.offsetMin) })),
      ],
    };
  }

  // Return leg
  const loadOutEnd = steps.find((s) => s.kind === "load_out" && s.skipReason === null)?.end ?? null;
  if (car.direct) {
    const start = stepStart(steps, "drive_back") ?? loadOutEnd;
    return {
      carId: car.id,
      start,
      end: add(start, car.segAMin),
      practiceRoomAt: null,
      stops: stopsOf(["home", "enroute"]).map((s) => ({ personId: s.personId, stop: s.stop, at: add(start, s.offsetMin) })),
    };
  }
  const driveBack = stepStart(steps, "drive_back");
  const practiceRoomAt = add(driveBack, car.segBMin);
  const homeStart = dayEnd(steps);
  return {
    carId: car.id,
    start: driveBack,
    end: add(homeStart, car.segAMin),
    practiceRoomAt,
    stops: [
      ...stopsOf(["enroute"]).map((s) => ({ personId: s.personId, stop: s.stop, at: add(driveBack, s.offsetMin) })),
      ...stopsOf(["home"]).map((s) => ({ personId: s.personId, stop: s.stop, at: add(homeStart, s.offsetMin) })),
    ],
  };
}

/** Outbound plan for every person on a car; people not on any car travel on their own ("self"). */
export function outboundPlans(cars: PlanCar[], steps: ComputedStep[], arrivalBufferMin: number): Map<string, PersonPlan> {
  const plans = new Map<string, PersonPlan>();
  for (const car of cars.filter((c) => c.leg === "out")) {
    const sched = scheduleCar(car, steps, arrivalBufferMin);
    if (car.driverId) {
      plans.set(car.driverId, {
        kind: "driver",
        carId: car.id,
        leaveAt: sched.start,
        target: personalTarget(steps, car.direct),
      });
    }
    for (const seat of car.seats) {
      if (seat.stop === "none" && !car.direct) plans.set(seat.personId, { kind: "passenger", carId: car.id });
      else {
        const at = sched.stops.find((s) => s.personId === seat.personId)?.at ?? null;
        plans.set(seat.personId, { kind: "pickup", carId: car.id, driverId: car.driverId, readyAt: at });
      }
    }
  }
  return plans;
}

/** Band drive minutes = the longest non-direct car segment B, never shorter than the plain route. */
export function bandDriveMinutes(baseline: number | null, cars: PlanCar[], leg: Leg): number | null {
  const segs = cars
    .filter((c) => c.leg === leg && !c.direct && c.seats.some((s) => s.stop === "enroute") && c.segBMin != null)
    .map((c) => c.segBMin!);
  if (baseline == null && !segs.length) return null;
  return Math.max(baseline ?? 0, ...segs);
}
