import { describe, expect, it } from "vitest";
import { bandMoveMinutes, carAtHand, homeTime, leaveTime, movePlans, moveStatus, statusFinder, type PlanVehicle } from "./moves";
import { computeTimeline, type StepInput, type StepKind } from "./timeline";
import { formatTime, parseLocalDateTime } from "./time";

const at = (s: string) => parseLocalDateTime(s)!;
const step = (id: string, kind: StepKind, durationMin: number, extra: Partial<StepInput> = {}): StepInput => ({
  id, kind, label: id, durationMin, pinnedAt: null, skipped: false, ...extra,
});
// gather 16:45 · load 17:00 · out 17:30–18:30 · soundcheck 18:30 · show 20:00 · back 21:00–22:00 · home 22:00
const steps = computeTimeline({ showStart: at("2026-12-20T20:00"), endMode: "return", preloadStart: null, preloadDurationMin: null }, [
  step("gather", "move", 15, { moveFrom: "homes", moveTo: "practice_room", cargo: "people" }),
  step("load", "pack", 30),
  step("out", "move", 60, { moveFrom: "practice_room", moveTo: "venue", cargo: "both" }),
  step("soundcheck", "soundcheck", 90),
  step("show", "show", 60),
  step("back", "move", 60, { moveFrom: "venue", moveTo: "practice_room", cargo: "both" }),
  step("home", "move", 0, { moveFrom: "practice_room", moveTo: "homes", cargo: "people" }),
]).steps;
const s = (id: string) => steps.find((x) => x.id === id)!;
const t = (d: Date | null) => (d ? formatTime(d) : "-");

// Zoli goes his own way to the venue on "out" and home from the venue on "back"; Bence walks to
// the gathering and home from the practice room.
const own = { drew: [null, null], kata: [null, null], bence: ["gather", "home"], zoli: ["out", "back"] } as const;
const people = (id: string) =>
  Object.entries(own).map(([personId, [thereStepId, backStepId]]) => ({
    personId,
    status: moveStatus(s(id), steps, { thereStepId, backStepId }),
    travelMin: personId === "bence" ? 25 : personId === "zoli" ? 70 : null,
  }));
const vehicles: PlanVehicle[] = [
  { id: "g1", stepId: "gather", carId: "car1", driverId: "drew", routeMin: 30, seats: [{ personId: "kata", stop: "home", offsetMin: 12 }] },
  { id: "h1", stepId: "home", carId: "car1", driverId: "drew", routeMin: 35, seats: [{ personId: "kata", stop: "home", offsetMin: 20 }] },
  { id: "o1", stepId: "out", carId: "car1", driverId: "drew", routeMin: 60, seats: [{ personId: "kata", stop: "none", offsetMin: null }] },
];

describe("movePlans", () => {
  it("getting there: drivers and self-travellers arrive by the gathering minus the buffer, pickups on the way", () => {
    const p = movePlans(s("gather"), steps, vehicles, people("gather"), 10);
    expect(t(leaveTime(p.get("drew")))).toBe("16:05"); // 16:45 − 10 − 30
    expect(t(leaveTime(p.get("kata")))).toBe("16:17"); // picked up 12 min after Drew leaves
    expect(t(leaveTime(p.get("bence")))).toBe("16:10"); // 25 min on their own
    expect(p.get("zoli")?.kind).toBe("away"); // not counted on before his own way
  });

  it("own way to the venue: arrive by the end of that move", () => {
    const p = movePlans(s("out"), steps, vehicles, people("out"), 10);
    expect(t(leaveTime(p.get("zoli")))).toBe("17:10"); // soundcheck 18:30 − 10 − 70
  });

  it("going home: everyone leaves at the move's start, drop-offs on the way, direct people from the venue", () => {
    const p = movePlans(s("home"), steps, vehicles, people("home"), 10);
    expect(t(homeTime(p.get("kata")))).toBe("22:20");
    expect(t(homeTime(p.get("drew")))).toBe("22:35");
    expect(t(homeTime(p.get("bence")))).toBe("22:25");
    expect(p.get("zoli")?.kind).toBe("away"); // went home from the venue
  });

  it("own way home from the venue: leaves when the band leaves", () => {
    const p = movePlans(s("back"), steps, vehicles, people("back"), 10);
    expect(t(homeTime(p.get("zoli")))).toBe("22:10"); // 21:00 + 70
    expect(p.get("bence")?.kind).toBe("self"); // still with the band, no car yet
  });

  it("band moves: riders ride, the rest is either on their own way or not placed yet", () => {
    const p = movePlans(s("out"), steps, vehicles, people("out"), 10);
    expect(p.get("zoli")).toMatchObject({ kind: "self", travelMin: 70 }); // his own way is this move
    expect(p.get("kata")).toMatchObject({ kind: "rider", stop: "none" });
    expect(p.get("bence")?.kind).toBe("self");
  });
});

describe("statusFinder", () => {
  it("dropped off at home on the way back, or riding home in someone's own car: gone after that move", () => {
    const list = [{ personId: "kata", thereStepId: null, backStepId: null }, { personId: "lili", thereStepId: null, backStepId: null }];
    const cars: PlanVehicle[] = [
      { id: "b1", stepId: "back", carId: "car1", driverId: "drew", routeMin: 60, seats: [{ personId: "kata", stop: "enroute", offsetMin: 30 }] },
      { id: "b2", stepId: "back", carId: "car2", driverId: "zoli", routeMin: 60, ownWay: true, seats: [{ personId: "lili", stop: "none", offsetMin: null }] },
      // on the way there, a stop doesn't take anyone out
      { id: "o2", stepId: "out", carId: "car1", driverId: "drew", routeMin: 60, seats: [{ personId: "kata", stop: "enroute", offsetMin: 30 }] },
    ];
    const status = statusFinder(steps, list, cars);
    expect(["out", "back", "home"].map((id) => status(s(id), "kata"))).toEqual(["team", "team", "away"]);
    expect(["out", "back", "home"].map((id) => status(s(id), "lili"))).toEqual(["team", "team", "away"]);
  });
});

describe("carAtHand", () => {
  it("their car is with them at home, then only where it went along", () => {
    // drew drives car1 to the gathering and on "out"; kata rides with drew; bence walks to the gathering.
    const cars: PlanVehicle[] = [
      { id: "g1", stepId: "gather", carId: "car1", driverId: "drew", routeMin: 30, seats: [{ personId: "kata", stop: "home", offsetMin: 12 }] },
      { id: "o1", stepId: "out", carId: "car1", driverId: "drew", routeMin: 60, seats: [{ personId: "kata", stop: "none", offsetMin: null }] },
    ];
    const status = statusFinder(steps, [{ personId: "bence", thereStepId: "gather", backStepId: null }], cars);
    const here = carAtHand(steps, cars, status);
    expect(here("gather", "kata", "kataCar")).toBe(true); // still at home
    expect(here("out", "kata", "kataCar")).toBe(false); // taken to the practice room: her car stayed home
    expect(here("out", "bence", "benceCar")).toBe(false); // walked there
    expect(here("out", "drew", "car1")).toBe(true); // came along
    expect(here("back", "drew", "car1")).toBe(true);
    expect(here("back", "kata", "kataCar")).toBe(false);
  });
});

describe("bandMoveMinutes", () => {
  it("is the longest route through en-route stops, never shorter than the plain route", () => {
    const v = (routeMin: number, enroute: boolean): PlanVehicle => ({
      id: String(routeMin), stepId: "out", carId: null, driverId: null, routeMin,
      seats: enroute ? [{ personId: "x", stop: "enroute", offsetMin: 5 }] : [],
    });
    expect(bandMoveMinutes(60, [v(75, true), v(90, false)])).toBe(75);
    expect(bandMoveMinutes(60, [v(50, true)])).toBe(60);
    expect(bandMoveMinutes(null, [])).toBeNull();
  });
});
