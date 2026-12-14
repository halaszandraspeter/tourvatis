// Pure: when does each person have to leave? Unit-tested in personal.test.ts.
import type { ComputedStep } from "./timeline";

export type PersonalTarget = {
  /** Where the person has to be. */
  place: "practice_room" | "venue";
  /** When they have to be there (before the arrival buffer). */
  at: Date;
  /** The step they arrive for. */
  stepLabel: string;
};

const VENUE_ARRIVAL_KINDS = ["load_in", "soundcheck", "show"] as const;

/**
 * Practice-room people arrive for the meet step (or the first active step if meet is skipped).
 * People going direct arrive for load-in (or soundcheck / show if those come first or load-in is skipped).
 */
export function personalTarget(steps: ComputedStep[], goesDirect: boolean): PersonalTarget | null {
  const active = steps.filter((s) => s.start && s.skipReason === null);
  if (!active.length) return null;
  if (goesDirect) {
    const s = active.find((x) => (VENUE_ARRIVAL_KINDS as readonly string[]).includes(x.kind));
    return s ? { place: "venue", at: s.start!, stepLabel: s.label } : null;
  }
  const s = active.find((x) => x.kind === "meet") ?? active[0];
  return { place: "practice_room", at: s.start!, stepLabel: s.label };
}

/** The time to arrive: target minus the arrival buffer. */
export function arriveBy(target: PersonalTarget, arrivalBufferMin: number) {
  return new Date(target.at.getTime() - arrivalBufferMin * 60_000);
}

/** Leave time = target − buffer − travel. Null while the travel time is unknown. */
export function leaveAt(target: PersonalTarget, travelMin: number | null, arrivalBufferMin: number): Date | null {
  if (travelMin == null) return null;
  return new Date(arriveBy(target, arrivalBufferMin).getTime() - travelMin * 60_000);
}
