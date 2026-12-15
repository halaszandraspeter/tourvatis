import type { StepKind } from "@/db/schema";
import { ACCENTS, type Accent, type AccentKey } from "./colors";

/**
 * Timeline phases get a colour each, the same everywhere (event page, Napom, templates):
 * travel = sky, gear handling = amber, soundcheck = teal, show = violet, meeting = indigo.
 */
const PHASE: Record<StepKind, AccentKey> = {
  meet: "indigo",
  load: "amber",
  drive_out: "sky",
  load_in: "amber",
  soundcheck: "teal",
  show: "violet",
  load_out: "amber",
  drive_back: "sky",
  unload: "amber",
  finish: "slate",
  custom: "slate",
};

export function phaseAccent(kind: StepKind): Accent {
  return ACCENTS[PHASE[kind]];
}
