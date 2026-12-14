import { describe, expect, it } from "vitest";
import { arriveBy, leaveAt, personalTarget } from "./personal";
import { computeTimeline, type StepInput, type StepKind } from "./timeline";
import { formatTime, parseLocalDateTime } from "./time";

const at = (s: string) => parseLocalDateTime(s)!;
let n = 0;
const step = (kind: StepKind, durationMin: number, extra: Partial<StepInput> = {}): StepInput => ({
  id: `p${n++}`, kind, label: kind, durationMin, bufferMin: 0, pinnedAt: null, skipped: false, ...extra,
});
const timeline = (steps: StepInput[], preload = false) =>
  computeTimeline(
    { showStart: at("2026-12-20T20:00"), endMode: "return", preloadStart: preload ? at("2026-12-19T19:00") : null, preloadDurationMin: 30 },
    steps,
  ).steps;

const day = () => [step("meet", 15), step("load", 30), step("drive_out", 60), step("load_in", 30), step("soundcheck", 30), step("show", 60)];

describe("personal departures", () => {
  it("practice-room people arrive for the meet step", () => {
    const t = personalTarget(timeline(day()), false)!;
    expect(t.place).toBe("practice_room");
    expect(formatTime(t.at)).toBe("17:15"); // 20:00 −30 soundcheck −30 load-in −60 drive −30 load −15 meet
    expect(formatTime(arriveBy(t, 10))).toBe("17:05");
    expect(formatTime(leaveAt(t, 25, 10)!)).toBe("16:40");
  });

  it("people going direct arrive for load-in at the venue", () => {
    const t = personalTarget(timeline(day()), true)!;
    expect(t.place).toBe("venue");
    expect(t.stepLabel).toBe("load_in");
    expect(formatTime(t.at)).toBe("19:00");
  });

  it("falls back to the first active step when meet is skipped (e.g. pre-loaded day)", () => {
    const steps = day();
    steps[0].skipped = true;
    const t = personalTarget(timeline(steps, true), false)!;
    expect(t.stepLabel).toBe("drive_out"); // load skipped by preload, meet skipped manually
  });

  it("direct falls back to soundcheck/show when load-in is skipped", () => {
    const steps = day();
    steps[3].skipped = true;
    expect(personalTarget(timeline(steps), true)!.stepLabel).toBe("soundcheck");
  });

  it("unknown travel time → no leave time", () => {
    const t = personalTarget(timeline(day()), false)!;
    expect(leaveAt(t, null, 10)).toBeNull();
  });
});
