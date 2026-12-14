import { describe, expect, it } from "vitest";
import { eventMoves, locationAt, sameLoc, type EventGearInput, type Loc } from "./gear";
import { computeTimeline, type StepInput, type StepKind } from "./timeline";
import { formatTime, parseLocalDateTime } from "./time";

const at = (s: string) => parseLocalDateTime(s)!;
let n = 0;
const step = (kind: StepKind, durationMin: number, extra: Partial<StepInput> = {}): StepInput => ({
  id: `g${n++}`, kind, label: kind, durationMin, bufferMin: 0, pinnedAt: null, skipped: false, ...extra,
});
const day = (opts: { endMode?: "return" | "continue"; preload?: boolean; skipUnload?: boolean } = {}) =>
  computeTimeline(
    {
      showStart: at("2026-12-20T20:00"),
      endMode: opts.endMode ?? "return",
      preloadStart: opts.preload ? at("2026-12-19T19:00") : null,
      preloadDurationMin: 30,
    },
    [
      step("meet", 15), step("load", 30), step("drive_out", 60), step("load_in", 30), step("show", 60),
      step("load_out", 30), step("drive_back", 60), step("unload", 30, { skipped: !!opts.skipUnload }), step("finish", 0),
    ],
  ).steps;
// load 18:00 (show 20:00 −30 load-in −60 drive −30), load_out 21:00, unload 22:30

const input = (extra: Partial<EventGearInput>): EventGearInput => ({
  eventId: "e1",
  steps: day(),
  preloadStart: null,
  endMode: "return",
  outCar: new Map([["drums", "carA"], ["guitar", "carA"]]),
  backCar: new Map([["drums", "carA"], ["guitar", "carB"]]),
  home: new Map<string, Loc>([["drums", { type: "practice_room" }], ["guitar", { type: "person_home", personId: "bence" }]]),
  ...extra,
});
const show = (ms: ReturnType<typeof eventMoves>) =>
  ms.map((m) => `${m.bundleId} ${formatTime(m.at)} ${m.to.type === "car" ? m.to.carId : m.to.type === "person_home" ? `home:${m.to.personId}` : "room"}`);

describe("eventMoves", () => {
  it("load → out car, load-out → changed car only, unload → home", () => {
    expect(show(eventMoves(input({})))).toEqual([
      "drums 18:00 carA",
      "guitar 18:00 carA",
      "guitar 21:00 carB",
      "drums 22:30 room",
      "guitar 22:30 home:bence",
    ]);
  });

  it("pre-load day moves gear into the car the evening before", () => {
    const ms = eventMoves(input({ steps: day({ preload: true }), preloadStart: at("2026-12-19T19:00") }));
    expect(ms[0].at).toEqual(at("2026-12-19T19:00"));
    expect(ms[0].note).toBe("Előpakolás");
  });

  it("continue: gear stays in the cars", () => {
    expect(show(eventMoves(input({ steps: day({ endMode: "continue" }), endMode: "continue" })))).toEqual([
      "drums 18:00 carA",
      "guitar 18:00 carA",
    ]);
  });

  it("skipped unload: gear stays in the return cars", () => {
    expect(show(eventMoves(input({ steps: day({ skipUnload: true }) })))).toEqual([
      "drums 18:00 carA",
      "guitar 18:00 carA",
      "guitar 21:00 carB",
    ]);
  });
});

describe("locationAt", () => {
  const room: Loc = { type: "practice_room" };
  const moves = [
    { bundleId: "drums", at: at("2026-12-20T17:30"), to: { type: "car", carId: "carA" } as Loc, eventId: "e1" },
    { bundleId: "drums", at: at("2026-12-21T10:00"), to: { type: "car", carId: "carB" } as Loc, eventId: null },
  ];
  it("defaults to home without moves", () => {
    expect(locationAt("drums", [], room, at("2026-12-25T00:00"))).toEqual(room);
  });
  it("latest move at or before the time wins", () => {
    expect(locationAt("drums", moves, room, at("2026-12-20T18:00"))).toEqual({ type: "car", carId: "carA" });
    expect(locationAt("drums", moves, room, at("2026-12-22T00:00"))).toEqual({ type: "car", carId: "carB" });
    expect(locationAt("drums", moves, room, at("2026-12-20T17:30"))).toEqual({ type: "car", carId: "carA" });
  });
  it("strict + exclude the event's own moves for pre-fill", () => {
    expect(locationAt("drums", moves, room, at("2026-12-20T17:30"), { strict: true })).toEqual(room);
    expect(locationAt("drums", moves, room, at("2026-12-20T18:00"), { excludeEventId: "e1" })).toEqual(room);
  });
  it("sameLoc compares ids", () => {
    expect(sameLoc({ type: "car", carId: "a" }, { type: "car", carId: "a" })).toBe(true);
    expect(sameLoc({ type: "car", carId: "a" }, { type: "car", carId: "b" })).toBe(false);
    expect(sameLoc(room, { type: "person_home", personId: "x" })).toBe(false);
  });
});
