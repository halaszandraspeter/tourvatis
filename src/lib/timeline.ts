// Pure timeline engine. No DB / framework imports, unit-tested in timeline.test.ts.
//
// A day is a list of steps. Most are activities at one place (pack, soundcheck, show, custom);
// "move" steps take people and/or gear from one place to another:
// - gather:   homes → a place (everyone gets to the practice room, each from their own home),
// - band:     place → place (the band cars from the practice room to the venue and back),
// - disperse: a place → homes (everyone goes home).
// A "pack" step is loading or unloading: it is loading when a move follows, unloading when one precedes.

export type StepKind = "move" | "pack" | "soundcheck" | "show" | "custom";
export type MovePlace = "homes" | "practice_room" | "venue" | "custom";
export type MoveCargo = "people" | "gear" | "both";
export type MoveType = "gather" | "band" | "disperse";

export type StepInput = {
  id: string;
  kind: StepKind;
  label: string;
  durationMin: number;
  bufferMin: number;
  pinnedAt: Date | null;
  skipped: boolean;
  moveFrom?: MovePlace | null;
  moveTo?: MovePlace | null;
  cargo?: MoveCargo | null;
  /** Band moves: computed travel minutes (longest car route), before buffer. */
  computedMin?: number | null;
  /** Moves from / to a "custom" place: where that is. */
  placeAddress?: string | null;
  placeLat?: number | null;
  placeLng?: number | null;
};

export type EventInput = {
  showStart: Date;
  endMode: "return" | "continue";
  preloadStart: Date | null;
  preloadDurationMin: number | null;
  /** Not the practice room → everyone and the gear are already together in the cars. */
  startMode?: "practice_room" | "previous_event" | "custom";
};

export type SkipReason = "manual" | "preload" | "continue" | "chained";
export type PackRole = "in" | "out" | null;

export type ComputedStep = StepInput & {
  start: Date | null;
  end: Date | null;
  /** Duration actually used in the chain (band moves: travel + buffer, rounded up to 5). */
  effectiveMin: number;
  /** true when a band move's travel time came from the Routes API rather than the estimate. */
  driveComputed: boolean;
  /** Band moves: the travel minutes used before buffer/rounding. Others: the duration. */
  baseMin: number;
  /** Band moves: the buffer added on top of the travel time. */
  bufferUsed: number;
  skipReason: SkipReason | null;
  moveType: MoveType | null;
  /** Pack steps: loading into the cars ("in") or unloading ("out"). */
  packRole: PackRole;
};

/** Global settings that apply to every event (Beállítások). */
export type TimelineOptions = {
  /** Buffer added to every band move's travel time. Falls back to the step's own buffer. */
  driveBufferMin?: number;
  /** Length of the gathering at the practice room. Falls back to the step's own duration. */
  gatherMin?: number;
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

export function moveType(s: Pick<StepInput, "kind" | "moveFrom" | "moveTo">): MoveType | null {
  if (s.kind !== "move") return null;
  if (s.moveFrom === "homes") return "gather";
  if (s.moveTo === "homes") return "disperse";
  return "band";
}

export const isBandMove = (s: Pick<StepInput, "kind" | "moveFrom" | "moveTo">) => moveType(s) === "band";
/**
 * What a move carries follows from where it goes (no setting): trips from or to everyone's homes
 * carry people (and their own things), every other trip can carry gear too — at the practice room
 * the gear is there to load, at a venue or on the way back it can be repacked.
 */
export const carriesGear = (s: Pick<StepInput, "kind" | "moveFrom" | "moveTo">) => s.kind === "move" && s.moveFrom !== "homes" && s.moveTo !== "homes";
export const carriesPeople = (s: Pick<StepInput, "kind">) => s.kind === "move";

/** Generic pack steps are named after what they do here; custom names are kept. */
export const GENERIC_PACK_LABELS = ["", "Pakolás", "Bepakolás", "Kipakolás"];
export function stepLabel(s: Pick<ComputedStep, "kind" | "label" | "packRole">) {
  if (s.kind === "pack" && GENERIC_PACK_LABELS.includes(s.label.trim())) {
    return s.packRole === "in" ? "Bepakolás" : s.packRole === "out" ? "Kipakolás" : "Pakolás";
  }
  return s.label;
}

function skipReasons(steps: StepInput[], event: EventInput): (SkipReason | null)[] {
  const out: (SkipReason | null)[] = steps.map((s) => (s.skipped ? "manual" : null));
  const firstBand = steps.findIndex((s, i) => out[i] === null && isBandMove(s));
  const chained = event.startMode != null && event.startMode !== "practice_room";
  if (firstBand >= 0) {
    for (let i = 0; i < firstBand; i++) {
      if (out[i] !== null) continue;
      const s = steps[i];
      if (chained && (s.kind === "pack" || s.kind === "move")) out[i] = "chained";
      else if (event.preloadStart && s.kind === "pack") out[i] = "preload";
    }
  }
  if (event.endMode === "continue") {
    const show = steps.findIndex((s) => s.kind === "show");
    const back = steps.findIndex((s, i) => i > show && out[i] === null && isBandMove(s) && s.moveTo === "practice_room");
    if (back >= 0) {
      for (let i = back; i < steps.length; i++) {
        if (out[i] === null && (steps[i].kind === "pack" || steps[i].kind === "move")) out[i] = "continue";
      }
    }
  }
  return out;
}

function effectiveDuration(step: StepInput, opts: TimelineOptions): { min: number; base: number; buffer: number; computed: boolean } {
  const own = Math.max(0, moveType(step) === "gather" ? (opts.gatherMin ?? step.durationMin) : step.durationMin);
  if (!isBandMove(step)) return { min: own, base: own, buffer: 0, computed: false };
  const base = Math.max(0, step.computedMin ?? own);
  const buffer = Math.max(0, opts.driveBufferMin ?? step.bufferMin);
  return { min: ceilTo5(base + buffer), base, buffer, computed: step.computedMin != null };
}

/**
 * Anchor = show start. Steps before the show chain backwards (each ends where the next starts),
 * steps after chain forwards. A pinned step keeps its time and restarts the chain from itself.
 * Skipped steps take no time and get no start.
 */
export function computeTimeline(event: EventInput, steps: StepInput[], opts: TimelineOptions = {}): Timeline {
  const reasons = skipReasons(steps, event);
  const out: ComputedStep[] = steps.map((s, i) => {
    const eff = effectiveDuration(s, opts);
    return {
      ...s,
      start: null,
      end: null,
      effectiveMin: eff.min,
      baseMin: eff.base,
      bufferUsed: eff.buffer,
      driveComputed: eff.computed,
      skipReason: reasons[i],
      moveType: moveType(s),
      packRole: null,
    };
  });
  const active = out.filter((s) => s.skipReason === null);
  active.forEach((s, i) => {
    if (s.kind !== "pack") return;
    if (active[i + 1] && carriesGear(active[i + 1])) s.packRole = "in";
    else if (active[i - 1] && carriesGear(active[i - 1])) s.packRole = "out";
  });
  const warnings: TimelineWarning[] = [];

  let anchor = active.findIndex((s) => s.kind === "show");
  if (anchor === -1) {
    warnings.push({ type: "no_show" });
    anchor = 0;
  }

  // A move has no time of its own: it always runs between the steps around it (an old pinned
  // time on one is ignored).
  const pinOf = (s: ComputedStep) => (s.kind === "move" ? null : s.pinnedAt);

  if (active.length) {
    const a = active[anchor];
    a.start = event.showStart;
    a.end = addMin(a.start, a.effectiveMin);

    for (let i = anchor - 1; i >= 0; i--) {
      const s = active[i];
      s.start = pinOf(s) ?? addMin(active[i + 1].start!, -s.effectiveMin);
      s.end = addMin(s.start, s.effectiveMin);
    }
    for (let i = anchor + 1; i < active.length; i++) {
      const s = active[i];
      s.start = pinOf(s) ?? active[i - 1].end!;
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

/** Active steps in order. */
export const activeSteps = (steps: ComputedStep[]) => steps.filter((s) => s.skipReason === null && s.start);

/** The first active band move to the venue (the trip to the gig). */
export const outboundMove = (steps: ComputedStep[]) =>
  activeSteps(steps).find((s) => s.moveType === "band" && s.moveTo === "venue") ?? null;

/** The first active band move leaving the venue after the show (the trip back). */
export function returnMove(steps: ComputedStep[]) {
  const act = activeSteps(steps);
  const show = act.findIndex((s) => s.kind === "show");
  return act.find((s, i) => i > show && s.moveType === "band" && s.moveFrom === "venue") ?? null;
}
