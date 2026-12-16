import { describe, expect, it } from "vitest";
import { eventMoves, locationAt, sameLoc, type EventGearInput, type Loc } from "./gear";
import { computeTimeline, type StepInput, type StepKind } from "./timeline";
import { formatTime, parseLocalDateTime } from "./time";

const at = (s: string) => parseLocalDateTime(s)!;
const step = (id: string, kind: StepKind, durationMin: number, extra: Partial<StepInput> = {}): StepInput => ({
  id, kind, label: "Pakolás", durationMin, bufferMin: 0, pinnedAt: null, skipped: false, ...extra,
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
      step("gather", "move", 15, { moveFrom: "homes", moveTo: "practice_room", cargo: "people" }),
      step("load", "pack", 30),
      step("out", "move", 60, { moveFrom: "practice_room", moveTo: "venue", cargo: "both" }),
      step("loadin", "pack", 30),
      step("show", "show", 60),
      step("loadout", "pack", 30),
      step("back", "move", 60, { moveFrom: "venue", moveTo: "practice_room", cargo: "both" }),
      step("unload", "pack", 30, { skipped: !!opts.skipUnload }),
      step("home", "move", 0, { moveFrom: "practice_room", moveTo: "homes", cargo: "people" }),
    ],
  ).steps;
// load 18:00 (show 20:00 −30 load-in −60 drive −30), load-out 21:00, unload 22:30

const input = (extra: Partial<EventGearInput>): EventGearInput => ({
  eventId: "e1",
  steps: day(),
  preloadStart: null,
  byMove: new Map([
    ["out", new Map([["drums", "carA"], ["guitar", "carA"]])],
    ["back", new Map([["drums", "carA"], ["guitar", "carB"]])],
  ]),
  home: new Map<string, Loc>([["drums", { type: "practice_room" }], ["guitar", { type: "person_home", personId: "bence" }]]),
  ...extra,
});
const show = (ms: ReturnType<typeof eventMoves>) =>
  ms.map((m) => `${m.bundleId} ${formatTime(m.at)} ${m.to.type === "car" ? m.to.carId : m.to.type === "person_home" ? `home:${m.to.personId}` : "room"}`);

describe("eventMoves", () => {
  it("load → car of the trip there, load-out → changed car only, unload → home", () => {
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
    expect(show(ms).slice(0, 2)).toEqual(["drums 19:00 carA", "guitar 19:00 carA"]);
    expect(ms[0].note).toBe("Előpakolás");
  });

  it("continue: gear stays in the cars", () => {
    expect(show(eventMoves(input({ steps: day({ endMode: "continue" }) })))).toEqual(["drums 18:00 carA", "guitar 18:00 carA"]);
  });

  it("skipped unload: gear comes out when the trip back ends", () => {
    const ms = show(eventMoves(input({ steps: day({ skipUnload: true }) })));
    expect(ms.slice(-2)).toEqual(["drums 22:30 room", "guitar 22:30 home:bence"]);
  });
});

describe("keeping gear in a car when going home", () => {
  it("unloads at the practice room, then the kept gear goes into the car and stays there", () => {
    const byMove = new Map([
      ["out", new Map([["drums", "carA"]])],
      ["back", new Map([["drums", "carA"]])],
      ["home", new Map([["drums", "carA"], ["bass", "carB"]])],
    ]);
    const ms = eventMoves(input({ byMove }));
    expect(show(ms)).toEqual(["drums 18:00 carA", "drums 22:30 room", "drums 23:00 carA", "bass 23:00 carB"]);
    expect(ms.at(-1)!.note).toBe("Az autóban marad");
    // The next day the bass is still in car B.
    const home = { type: "practice_room" } as const;
    expect(locationAt("bass", ms, home, at("2026-12-22T10:00"))).toEqual({ type: "car", carId: "carB" });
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

describe("home belongings at the gathering", () => {
  it("are loaded into the rider's car when the gathering starts", () => {
    const start = new Date("2027-03-20T15:00:00Z");
    const moves = eventMoves({
      eventId: "e",
      steps: [{ id: "g", kind: "move", moveFrom: "homes", moveTo: "practice_room", moveType: "gather", skipReason: null, start, end: start } as never],
      preloadStart: null,
      byMove: new Map([["g", new Map([["guitar", "carA"]])]]),
      home: new Map(),
    });
    expect(moves).toEqual([{ bundleId: "guitar", at: start, to: { type: "car", carId: "carA" }, eventId: "e", note: "Otthonról hozza" }]);
  });
});
