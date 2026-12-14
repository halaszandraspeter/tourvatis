// Pure timeline engine. No DB / framework imports, unit-tested in timeline.test.ts.

export type StepKind =
  | "meet"
  | "load"
  | "drive_out"
  | "load_in"
  | "soundcheck"
  | "show"
  | "load_out"
  | "drive_back"
  | "unload"
  | "finish"
  | "custom";

export type StepInput = {
  id: string;
  kind: StepKind;
  label: string;
  durationMin: number;
  bufferMin: number;
  pinnedAt: Date | null;
  skipped: boolean;
};

export type EventInput = {
  showStart: Date;
  endMode: "return" | "continue";
  preloadStart: Date | null;
  preloadDurationMin: number | null;
  /** Not the practice room → the gear is already in the cars, nothing to pack. */
  startMode?: "practice_room" | "previous_event" | "custom";
};

/** Computed drive times (minutes, without buffer). Absent → the step's own estimate is used. */
export type DriveTimes = { out?: number | null; back?: number | null };

export type SkipReason = "manual" | "preload" | "continue" | "chained";

export type ComputedStep = StepInput & {
  start: Date | null;
  end: Date | null;
  /** Duration actually used in the chain (drive steps: drive + buffer, rounded up to 5). */
  effectiveMin: number;
  /** true when the drive duration came from the Routes API rather than the template estimate. */
  driveComputed: boolean;
  /** Drive steps: the drive minutes used before buffer/rounding. Others: the duration. */
  baseMin: number;
  skipReason: SkipReason | null;
};

export type TimelineWarning =
  | { type: "overlap"; stepId: string; nextStepId: string; minutes: number }
  | { type: "gap"; stepId: string; nextStepId: string; minutes: number }
  | { type: "no_show" };

export type Timeline = {
  steps: ComputedStep[];
  preload: { start: Date; end: Date } | null;
  warnings: TimelineWarning[];
};

const MIN = 60_000;
const addMin = (d: Date, m: number) => new Date(d.getTime() + m * MIN);
export const ceilTo5 = (m: number) => Math.ceil(m / 5) * 5;

export function isDrive(kind: StepKind) {
  return kind === "drive_out" || kind === "drive_back";
}

function skipReason(step: StepInput, event: EventInput): SkipReason | null {
  if (step.skipped) return "manual";
  if (step.kind === "load" && event.preloadStart) return "preload";
  if (step.kind === "load" && event.startMode && event.startMode !== "practice_room") return "chained";
  if ((step.kind === "drive_back" || step.kind === "unload") && event.endMode === "continue") return "continue";
  return null;
}

function effectiveDuration(step: StepInput, drive: DriveTimes): { min: number; base: number; computed: boolean } {
  if (!isDrive(step.kind)) return { min: Math.max(0, step.durationMin), base: Math.max(0, step.durationMin), computed: false };
  const computed = step.kind === "drive_out" ? drive.out : drive.back;
  const base = Math.max(0, computed ?? step.durationMin);
  return { min: ceilTo5(base + Math.max(0, step.bufferMin)), base, computed: computed != null };
}

/**
 * Anchor = show start. Steps before the show chain backwards (each ends where the next starts),
 * steps after chain forwards. A pinned step keeps its time and restarts the chain from itself.
 * Skipped steps take no time and get no start.
 */
export function computeTimeline(event: EventInput, steps: StepInput[], drive: DriveTimes = {}): Timeline {
  const out: ComputedStep[] = steps.map((s) => {
    const eff = effectiveDuration(s, drive);
    return {
      ...s,
      start: null,
      end: null,
      effectiveMin: eff.min,
      baseMin: eff.base,
      driveComputed: eff.computed,
      skipReason: skipReason(s, event),
    };
  });
  const active = out.filter((s) => s.skipReason === null);
  const warnings: TimelineWarning[] = [];

  let anchor = active.findIndex((s) => s.kind === "show");
  if (anchor === -1) {
    warnings.push({ type: "no_show" });
    anchor = 0;
  }

  if (active.length) {
    const a = active[anchor];
    a.start = event.showStart;
    a.end = addMin(a.start, a.effectiveMin);

    for (let i = anchor - 1; i >= 0; i--) {
      const s = active[i];
      s.start = s.pinnedAt ?? addMin(active[i + 1].start!, -s.effectiveMin);
      s.end = addMin(s.start, s.effectiveMin);
    }
    for (let i = anchor + 1; i < active.length; i++) {
      const s = active[i];
      s.start = s.pinnedAt ?? active[i - 1].end!;
      s.end = addMin(s.start, s.effectiveMin);
    }

    for (let i = 0; i + 1 < active.length; i++) {
      const a = active[i];
      const b = active[i + 1];
      const diff = Math.round((b.start!.getTime() - a.end!.getTime()) / MIN);
      if (diff < 0) warnings.push({ type: "overlap", stepId: a.id, nextStepId: b.id, minutes: -diff });
      else if (diff > 0) warnings.push({ type: "gap", stepId: a.id, nextStepId: b.id, minutes: diff });
    }
  }

  const preload =
    event.preloadStart != null
      ? { start: event.preloadStart, end: addMin(event.preloadStart, event.preloadDurationMin ?? 0) }
      : null;

  return { steps: out, preload, warnings };
}
