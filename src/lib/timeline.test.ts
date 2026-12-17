import { describe, expect, it } from "vitest";
import { carriesGear, computeTimeline, stepLabel, type EventInput, type StepInput, type StepKind } from "./timeline";
import { formatTime, parseLocalDateTime, resolveNearTime } from "./time";

const at = (s: string) => parseLocalDateTime(s)!;
let n = 0;
const step = (kind: StepKind, durationMin: number, extra: Partial<StepInput> = {}): StepInput => ({
  id: `s${n++}`,
  kind,
  label: kind,
  durationMin,
  bufferMin: 0,
  pinnedAt: null,
  skipped: false,
  ...extra,
});
const move = (label: string, from: StepInput["moveFrom"], to: StepInput["moveTo"], durationMin: number, extra: Partial<StepInput> = {}) =>
  step("move", durationMin, { label, moveFrom: from, moveTo: to, cargo: from === "homes" || to === "homes" ? "people" : "both", ...extra });
const pack = (durationMin: number, extra: Partial<StepInput> = {}) => step("pack", durationMin, { label: "Pakolás", ...extra });
const event = (extra: Partial<EventInput> = {}): EventInput => ({
  showStart: at("2026-12-20T20:00"),
  endMode: "return",
  preloadStart: null,
  preloadDurationMin: null,
  ...extra,
});
const times = (t: ReturnType<typeof computeTimeline>) =>
  t.steps.map((s) => `${stepLabel(s)} ${s.start ? formatTime(s.start) : "-"}`);

const standard = () => [
  move("Gyülekezés", "homes", "practice_room", 15),
  pack(30),
  move("Oda", "practice_room", "venue", 60, { bufferMin: 15 }),
  pack(30),
  step("soundcheck", 45),
  step("custom", 60),
  step("show", 60),
  pack(30),
  move("Vissza", "venue", "practice_room", 60, { bufferMin: 15 }),
  pack(30),
  move("Hazaindulás", "practice_room", "homes", 0),
];

describe("computeTimeline", () => {
  it("chains backwards and forwards from the show start", () => {
    const t = computeTimeline(event(), standard());
    expect(times(t)).toEqual([
      "Gyülekezés 15:45",
      "Bepakolás 16:00",
      "Oda 16:30", // 60 + 15 buffer
      "Kipakolás 17:45",
      "soundcheck 18:15",
      "custom 19:00",
      "show 20:00",
      "Bepakolás 21:00",
      "Vissza 21:30",
      "Kipakolás 22:45",
      "Hazaindulás 23:15",
    ]);
    expect(t.warnings).toEqual([]);
    expect(t.steps.map((s) => s.moveType).filter(Boolean)).toEqual(["gather", "band", "band", "disperse"]);
  });

  it("names generic pack steps by what they do, keeps custom names", () => {
    const t = computeTimeline(event(), [pack(10), move("Oda", "practice_room", "venue", 30), pack(10, { label: "Behordás" }), step("show", 60)]);
    expect(t.steps.map(stepLabel)).toEqual(["Bepakolás", "Oda", "Behordás", "show"]);
    expect(t.steps[2].packRole).toBe("out");
  });

  it("uses computed travel time plus buffer, rounded up to 5 minutes (band moves only)", () => {
    const t = computeTimeline(event(), [move("Oda", "practice_room", "venue", 999, { bufferMin: 10, computedMin: 47 }), step("show", 60)]);
    expect(t.steps[0].effectiveMin).toBe(60); // 47 + 10 = 57 → 60
    expect(t.steps[0].driveComputed).toBe(true);
    expect(formatTime(t.steps[0].start!)).toBe("19:00");
    const homes = computeTimeline(event(), [move("Gyülekezés", "homes", "practice_room", 15, { bufferMin: 10, computedMin: 99 }), step("show", 60)]);
    expect(homes.steps[0].effectiveMin).toBe(15);
  });

  it("a pinned step before the show restarts the backward chain", () => {
    const steps = [move("Gy", "homes", "practice_room", 15), pack(30), step("soundcheck", 30), step("show", 60)];
    steps[1].pinnedAt = at("2026-12-20T18:00"); // pinned earlier than computed 18:30
    const t = computeTimeline(event(), steps);
    expect(times(t)).toEqual(["Gy 17:45", "Pakolás 18:00", "soundcheck 19:30", "show 20:00"]);
    expect(t.warnings).toEqual([{ type: "gap", stepId: steps[1].id, nextStepId: steps[2].id, minutes: 60 }]);
  });

  it("a pinned step after the show restarts the forward chain and flags overlaps", () => {
    const steps = [step("show", 60), pack(30), move("Haza", "practice_room", "homes", 0)];
    steps[1].pinnedAt = at("2026-12-20T20:45"); // before the show ends
    const t = computeTimeline(event(), steps);
    expect(times(t)).toEqual(["show 20:00", "Pakolás 20:45", "Haza 21:15"]);
    expect(t.warnings).toEqual([{ type: "overlap", stepId: steps[0].id, nextStepId: steps[1].id, minutes: 15 }]);
  });

  it("recalculates unpinned steps when the show moves, pinned ones stay", () => {
    const steps = [move("Gy", "homes", "practice_room", 15), step("soundcheck", 30), step("show", 60)];
    steps[1].pinnedAt = at("2026-12-20T17:00");
    const t = computeTimeline(event({ showStart: at("2026-12-20T21:00") }), steps);
    expect(times(t)).toEqual(["Gy 16:45", "soundcheck 17:00", "show 21:00"]);
  });

  it("a move always follows the steps around it (an old pinned time is ignored)", () => {
    const steps = [move("Gy", "homes", "practice_room", 15), step("soundcheck", 30), step("show", 60)];
    steps[0].pinnedAt = at("2026-12-20T17:00");
    const t = computeTimeline(event({ showStart: at("2026-12-20T21:00") }), steps);
    expect(times(t)).toEqual(["Gy 20:15", "soundcheck 20:30", "show 21:00"]);
  });

  it("skips manual, preload and continue steps without consuming time", () => {
    const steps = standard();
    steps[5].skipped = true; // custom
    const t = computeTimeline(event({ preloadStart: at("2026-12-19T19:00"), preloadDurationMin: 45, endMode: "continue" }), steps);
    const r = t.steps.map((s) => s.skipReason);
    expect(r).toEqual([null, "preload", null, null, null, "manual", null, null, "continue", "continue", "continue"]);
    expect(formatTime(t.steps[4].start!)).toBe("19:15"); // soundcheck
    expect(formatTime(t.steps[0].start!)).toBe("17:15"); // packing skipped → gathering right before leaving
    expect(t.preload).toEqual({ start: at("2026-12-19T19:00"), end: at("2026-12-19T19:45") });
  });

  it("handles a show past midnight", () => {
    const t = computeTimeline(event({ showStart: at("2026-12-21T00:30") }), [step("soundcheck", 60), step("show", 60)]);
    expect(t.steps[0].start).toEqual(at("2026-12-20T23:30"));
  });

  it("warns when there is no show step and anchors on the first step", () => {
    const t = computeTimeline(event(), [move("Gy", "homes", "practice_room", 15), move("Haza", "practice_room", "homes", 0)]);
    expect(t.warnings).toContainEqual({ type: "no_show" });
    expect(times(t)).toEqual(["Gy 20:00", "Haza 20:15"]);
  });
});

describe("time helpers", () => {
  it("parses Budapest wall clock across DST", () => {
    expect(at("2026-07-01T20:00").toISOString()).toBe("2026-07-01T18:00:00.000Z"); // CEST
    expect(at("2026-12-20T20:00").toISOString()).toBe("2026-12-20T19:00:00.000Z"); // CET
  });

  it("resolves a time-only input to the nearest day", () => {
    const near = at("2026-12-20T23:30");
    expect(resolveNearTime("00:15", near)).toEqual(at("2026-12-21T00:15"));
    expect(resolveNearTime("22:00", near)).toEqual(at("2026-12-20T22:00"));
    expect(resolveNearTime("25:00", near)).toBeNull();
  });
});

describe("chained start", () => {
  it("skips getting there and packing when the day starts away from the practice room", () => {
    const t = computeTimeline(event({ startMode: "previous_event" }), standard());
    expect(t.steps.slice(0, 2).map((s) => s.skipReason)).toEqual(["chained", "chained"]);
    expect(times(t)[2]).toBe("Oda 16:30");
    const normal = computeTimeline(event({ startMode: "practice_room" }), standard());
    expect(normal.steps[1].skipReason).toBeNull();
  });
});

describe("normalizeTime", () => {
  it("accepts common ways of typing a 24h time", async () => {
    const { normalizeTime } = await import("./time");
    expect(["20:00", "2000", "20.00", "20", "8:5", "0805", "24:00", "ab"].map(normalizeTime)).toEqual([
      "20:00", "20:00", "20:00", "20:00", "08:05", "08:05", null, null,
    ]);
  });
});

describe("global settings", () => {
  it("use the settings' travel buffer and gathering length instead of the step's own", () => {
    const steps = standard().map((s) => (s.kind === "move" ? { ...s, bufferMin: 0 } : s));
    const t = computeTimeline(event(), steps, { driveBufferMin: 10, gatherMin: 10 });
    const oda = t.steps.find((s) => s.label === "Oda")!;
    expect(oda.effectiveMin).toBe(70);
    expect(oda.bufferUsed).toBe(10);
    const gather = t.steps.find((s) => s.label === "Gyülekezés")!;
    expect(gather.effectiveMin).toBe(10);
    // Unloading at the venue 17:45 ← 70-minute trip ← 30-minute loading ← 10-minute gathering.
    expect(formatTime(gather.start!)).toBe("15:55");
  });

  it("fall back to the step's own values without settings", () => {
    const t = computeTimeline(event(), standard());
    expect(t.steps.find((s) => s.label === "Oda")!.bufferUsed).toBe(15);
    expect(t.steps.find((s) => s.label === "Gyülekezés")!.effectiveMin).toBe(15);
  });
});

describe("what a move carries", () => {
  it("follows from where it goes: home trips carry people only, every other trip gear too", () => {
    const m = (moveFrom: string, moveTo: string, cargo: "people" | "gear" | "both" | null = null) =>
      carriesGear({ kind: "move", moveFrom, moveTo, cargo } as Parameters<typeof carriesGear>[0]);
    expect(m("homes", "practice_room", "both")).toBe(false);
    expect(m("venue", "homes")).toBe(false);
    // an old "people only" setting no longer stops gear on a band trip
    expect(m("practice_room", "venue", "people")).toBe(true);
    expect(m("venue", "custom")).toBe(true);
    expect(carriesGear({ kind: "pack", moveFrom: null, moveTo: null } as Parameters<typeof carriesGear>[0])).toBe(false);
  });
});
