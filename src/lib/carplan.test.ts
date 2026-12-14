import { describe, expect, it } from "vitest";
import { bandDriveMinutes, outboundPlans, scheduleCar, type PlanCar } from "./carplan";
import { computeTimeline, type StepInput, type StepKind } from "./timeline";
import { formatTime, parseLocalDateTime } from "./time";

const at = (s: string) => parseLocalDateTime(s)!;
let n = 0;
const step = (kind: StepKind, durationMin: number, extra: Partial<StepInput> = {}): StepInput => ({
  id: `c${n++}`, kind, label: kind, durationMin, bufferMin: 0, pinnedAt: null, skipped: false, ...extra,
});
// meet 17:15, drive_out 18:00–19:00, load_in 19:00, show 20:00, load_out 21:00–21:30, drive_back 21:30–22:30, finish 23:00
const steps = computeTimeline(
  { showStart: at("2026-12-20T20:00"), endMode: "return", preloadStart: null, preloadDurationMin: null },
  [
    step("meet", 15), step("load", 30), step("drive_out", 60), step("load_in", 30), step("soundcheck", 30), step("show", 60),
    step("load_out", 30), step("drive_back", 60), step("unload", 30), step("finish", 0),
  ],
).steps;
const t = (d: Date | null) => (d ? formatTime(d) : null);

const car = (extra: Partial<PlanCar>): PlanCar => ({
  id: "car1", leg: "out", driverId: "drew", direct: false, segAMin: 20, segBMin: 70, seats: [], ...extra,
});

describe("scheduleCar outbound", () => {
  it("driver leaves so the car reaches the practice room by meet − buffer, home pickups on the way", () => {
    const s = scheduleCar(
      car({ segAMin: 35, seats: [{ personId: "bence", stop: "home", offsetMin: 15 }, { personId: "kata", stop: "enroute", offsetMin: 40 }] }),
      steps,
      10,
    );
    expect(t(s.practiceRoomAt)).toBe("17:05"); // meet 17:15 − 10
    expect(t(s.start)).toBe("16:30"); // − 35
    expect(s.stops.map((x) => `${x.personId} ${t(x.at)}`)).toEqual(["bence 16:45", "kata 18:40"]); // drive_out 18:00 + 40
  });

  it("direct car is timed to arrive for load-in", () => {
    const s = scheduleCar(car({ direct: true, segAMin: 90, seats: [{ personId: "bence", stop: "home", offsetMin: 10 }] }), steps, 10);
    expect(t(s.end)).toBe("18:50"); // load_in 19:00 − 10
    expect(t(s.start)).toBe("17:20");
    expect(t(s.stops[0].at)).toBe("17:30");
  });

  it("unknown route minutes → unknown times, no crash", () => {
    const s = scheduleCar(car({ segAMin: null, seats: [{ personId: "b", stop: "home", offsetMin: null }] }), steps, 10);
    expect(s.start).toBeNull();
    expect(s.stops[0].at).toBeNull();
  });
});

describe("scheduleCar return", () => {
  it("en-route drop-offs after the venue, home drop-offs after the day ends", () => {
    const s = scheduleCar(
      car({
        leg: "back", segAMin: 25, segBMin: 65,
        seats: [{ personId: "kata", stop: "enroute", offsetMin: 30 }, { personId: "bence", stop: "home", offsetMin: 12 }],
      }),
      steps,
      10,
    );
    expect(t(s.start)).toBe("21:30");
    expect(t(s.practiceRoomAt)).toBe("22:35");
    expect(s.stops.map((x) => `${x.personId} ${t(x.at)}`)).toEqual(["kata 22:00", "bence 23:12"]); // finish 23:00 + 12
    expect(t(s.end)).toBe("23:25");
  });
});

describe("outboundPlans", () => {
  it("classifies drivers, pickups and practice-room passengers", () => {
    const plans = outboundPlans(
      [
        car({ seats: [{ personId: "bence", stop: "home", offsetMin: 10 }, { personId: "peti", stop: "none", offsetMin: null }] }),
        car({ id: "car2", driverId: "kata", direct: true, segAMin: 60, seats: [{ personId: "zoli", stop: "none", offsetMin: null }] }),
      ],
      steps,
      10,
    );
    expect(plans.get("drew")?.kind).toBe("driver");
    expect(plans.get("bence")).toMatchObject({ kind: "pickup", carId: "car1", driverId: "drew" });
    expect(plans.get("peti")).toEqual({ kind: "passenger", carId: "car1" });
    // a "none" seat in a direct car can't board at the practice room → treated as a pickup without a time
    expect(plans.get("zoli")).toMatchObject({ kind: "pickup", carId: "car2", readyAt: null });
    expect(plans.get("nobody")).toBeUndefined();
  });
});

describe("bandDriveMinutes", () => {
  const cars = [
    car({ segBMin: 80, seats: [{ personId: "a", stop: "enroute", offsetMin: 20 }] }),
    car({ id: "c2", segBMin: 95, seats: [] }), // no en-route stop → baseline applies
    car({ id: "c3", direct: true, segBMin: 200, seats: [{ personId: "b", stop: "enroute", offsetMin: 5 }] }),
  ];
  it("takes the longest car with en-route stops, ignores direct cars", () => {
    expect(bandDriveMinutes(70, cars, "out")).toBe(80);
  });
  it("never shorter than the baseline", () => {
    expect(bandDriveMinutes(90, cars, "out")).toBe(90);
  });
  it("null when nothing is known", () => {
    expect(bandDriveMinutes(null, [], "out")).toBeNull();
  });
});
