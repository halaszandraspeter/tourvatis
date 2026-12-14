import { describe, expect, it } from "vitest";
import { computeTimeline, type EventInput, type StepInput, type StepKind } from "./timeline";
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
const event = (extra: Partial<EventInput> = {}): EventInput => ({
  showStart: at("2026-12-20T20:00"),
  endMode: "return",
  preloadStart: null,
  preloadDurationMin: null,
  ...extra,
});
const times = (t: ReturnType<typeof computeTimeline>) =>
  t.steps.map((s) => `${s.kind} ${s.start ? formatTime(s.start) : "-"}`);

const standard = () => [
  step("meet", 15),
  step("load", 30),
  step("drive_out", 60, { bufferMin: 15 }),
  step("load_in", 30),
  step("soundcheck", 45),
  step("custom", 60),
  step("show", 60),
  step("load_out", 30),
  step("drive_back", 60, { bufferMin: 15 }),
  step("unload", 30),
  step("finish", 0),
];

describe("computeTimeline", () => {
  it("chains backwards and forwards from the show start", () => {
    const t = computeTimeline(event(), standard());
    expect(times(t)).toEqual([
      "meet 15:45",
      "load 16:00",
      "drive_out 16:30", // 60 + 15 buffer
      "load_in 17:45",
      "soundcheck 18:15",
      "custom 19:00",
      "show 20:00",
      "load_out 21:00",
      "drive_back 21:30",
      "unload 22:45",
      "finish 23:15",
    ]);
    expect(t.warnings).toEqual([]);
  });

  it("uses computed drive time plus buffer, rounded up to 5 minutes", () => {
    const t = computeTimeline(event(), [step("drive_out", 999, { bufferMin: 10 }), step("show", 60)], { out: 47 });
    expect(t.steps[0].effectiveMin).toBe(60); // 47 + 10 = 57 → 60
    expect(t.steps[0].driveComputed).toBe(true);
    expect(formatTime(t.steps[0].start!)).toBe("19:00");
  });

  it("a pinned step before the show restarts the backward chain", () => {
    const steps = [step("meet", 15), step("load", 30), step("soundcheck", 30), step("show", 60)];
    steps[1].pinnedAt = at("2026-12-20T18:00"); // load pinned earlier than computed 18:30
    const t = computeTimeline(event(), steps);
    expect(times(t)).toEqual(["meet 17:45", "load 18:00", "soundcheck 19:30", "show 20:00"]);
    expect(t.warnings).toEqual([{ type: "gap", stepId: steps[1].id, nextStepId: steps[2].id, minutes: 60 }]);
  });

  it("a pinned step after the show restarts the forward chain and flags overlaps", () => {
    const steps = [step("show", 60), step("load_out", 30), step("finish", 0)];
    steps[1].pinnedAt = at("2026-12-20T20:45"); // before the show ends
    const t = computeTimeline(event(), steps);
    expect(times(t)).toEqual(["show 20:00", "load_out 20:45", "finish 21:15"]);
    expect(t.warnings).toEqual([{ type: "overlap", stepId: steps[0].id, nextStepId: steps[1].id, minutes: 15 }]);
  });

  it("recalculates unpinned steps when the show moves, pinned ones stay", () => {
    const steps = [step("meet", 15), step("soundcheck", 30), step("show", 60)];
    steps[0].pinnedAt = at("2026-12-20T17:00");
    const t = computeTimeline(event({ showStart: at("2026-12-20T21:00") }), steps);
    expect(times(t)).toEqual(["meet 17:00", "soundcheck 20:30", "show 21:00"]);
  });

  it("skips manual, preload and continue steps without consuming time", () => {
    const steps = standard();
    steps[5].skipped = true; // custom
    const t = computeTimeline(
      event({ preloadStart: at("2026-12-19T19:00"), preloadDurationMin: 45, endMode: "continue" }),
      steps,
    );
    const byKind = Object.fromEntries(t.steps.map((s) => [s.kind, s]));
    expect(byKind.load.skipReason).toBe("preload");
    expect(byKind.custom.skipReason).toBe("manual");
    expect(byKind.drive_back.skipReason).toBe("continue");
    expect(byKind.unload.skipReason).toBe("continue");
    expect(byKind.load.start).toBeNull();
    expect(formatTime(byKind.soundcheck.start!)).toBe("19:15");
    expect(formatTime(byKind.meet.start!)).toBe("17:15"); // load skipped → meet directly before drive
    expect(formatTime(byKind.finish.start!)).toBe("21:30"); // right after load_out
    expect(t.preload).toEqual({ start: at("2026-12-19T19:00"), end: at("2026-12-19T19:45") });
  });

  it("handles a show past midnight", () => {
    const t = computeTimeline(event({ showStart: at("2026-12-21T00:30") }), [step("soundcheck", 60), step("show", 60)]);
    expect(t.steps[0].start).toEqual(at("2026-12-20T23:30"));
  });

  it("warns when there is no show step and anchors on the first step", () => {
    const t = computeTimeline(event(), [step("meet", 15), step("finish", 0)]);
    expect(t.warnings).toContainEqual({ type: "no_show" });
    expect(times(t)).toEqual(["meet 20:00", "finish 20:15"]);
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
  it("skips packing when the day starts away from the practice room", () => {
    const t = computeTimeline(event({ startMode: "previous_event" }), standard());
    expect(t.steps.find((s) => s.kind === "load")?.skipReason).toBe("chained");
    // meet = drive start − 15, no packing slot in between
    expect(times(t)[0]).toBe("meet 16:15");
    const normal = computeTimeline(event({ startMode: "practice_room" }), standard());
    expect(normal.steps.find((s) => s.kind === "load")?.skipReason).toBeNull();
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
