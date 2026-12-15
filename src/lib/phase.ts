import type { StepKind } from "@/db/schema";
import { ACCENTS, type Accent, type AccentKey } from "./colors";

/**
 * Timeline phases get a colour each, the same everywhere (event page, Napom, templates):
 * travel = sky, gear handling = amber, soundcheck = teal, show = violet, meeting = indigo.
 */
const PHASE: Record<StepKind, AccentKey> = {
  move: "sky",
  pack: "amber",
  soundcheck: "teal",
  show: "violet",
  custom: "slate",
};

/** Getting there / going home are personal travel: indigo, the band's trips are sky. */
export function stepAccentKey(step: { kind: StepKind; moveFrom?: string | null; moveTo?: string | null }): AccentKey {
  if (step.kind === "move" && (step.moveFrom === "homes" || step.moveTo === "homes")) return "indigo";
  return PHASE[step.kind];
}

export function stepAccent(step: { kind: StepKind; moveFrom?: string | null; moveTo?: string | null }): Accent {
  return ACCENTS[stepAccentKey(step)];
}

export function phaseAccent(kind: StepKind): Accent {
  return ACCENTS[PHASE[kind]];
}
