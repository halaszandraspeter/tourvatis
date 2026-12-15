import {
  Car,
  CircleDot,
  Construction,
  Flag,
  Guitar,
  PackageMinus,
  PackagePlus,
  SlidersHorizontal,
  Unplug,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { StepKind } from "./timeline";

/** One icon per step type, so the activity is recognisable without reading the label. */
export const stepIcon: Record<StepKind, LucideIcon> = {
  meet: Users,
  load: PackagePlus,
  drive_out: Car,
  load_in: Construction,
  soundcheck: SlidersHorizontal,
  show: Guitar,
  load_out: Unplug,
  drive_back: Car,
  unload: PackageMinus,
  finish: Flag,
  custom: CircleDot,
};

export type StepStatus = "past" | "now" | "future";

/** Where a step stands relative to now (only meaningful on the day itself). */
export function stepStatus(step: { start: Date | null; end: Date | null }, now: Date): StepStatus | null {
  if (!step.start || !step.end) return null;
  if (step.end.getTime() <= now.getTime()) return "past";
  if (step.start.getTime() <= now.getTime()) return "now";
  return "future";
}
