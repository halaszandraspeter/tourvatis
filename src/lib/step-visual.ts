import {
  Car,
  CircleDot,
  Guitar,
  House,
  Package,
  PackageMinus,
  PackagePlus,
  Truck,
  Users,
  Volume2,
  type LucideIcon,
} from "lucide-react";
import type { StepKind } from "./timeline";

/** One icon per step type, so the activity is recognisable without reading the label. */
export const stepIcon: Record<StepKind, LucideIcon> = {
  move: Car,
  pack: Package,
  soundcheck: Volume2,
  show: Guitar,
  custom: CircleDot,
};

/** The icon of a concrete step: moves by direction and cargo, packing by loading / unloading. */
export function iconOf(step: {
  kind: StepKind;
  moveFrom?: string | null;
  moveTo?: string | null;
  cargo?: string | null;
  packRole?: "in" | "out" | null;
}): LucideIcon {
  if (step.kind === "move") {
    if (step.moveFrom === "homes") return Users;
    if (step.moveTo === "homes") return House;
    if (step.cargo === "gear") return Truck;
    return Car;
  }
  if (step.kind === "pack") return step.packRole === "in" ? PackagePlus : step.packRole === "out" ? PackageMinus : Package;
  return stepIcon[step.kind];
}

export type StepStatus = "past" | "now" | "future";

/** Where a step stands relative to now (only meaningful on the day itself). */
export function stepStatus(step: { start: Date | null; end: Date | null }, now: Date): StepStatus | null {
  if (!step.start || !step.end) return null;
  if (step.end.getTime() <= now.getTime()) return "past";
  if (step.start.getTime() <= now.getTime()) return "now";
  return "future";
}
