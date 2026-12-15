/**
 * Rough "does it fit" maths for a car. Space is counted in seats: the boot holds `trunkSlots`
 * seats' worth, and one seat holds 1 large, 2 medium or 4 small bundles. Only informative — the
 * app never stops anyone from packing more.
 */
import type { BundleSize } from "@/db/schema";

const UNITS: Record<BundleSize, number> = { small: 1, medium: 2, large: 4 };
const PER_SEAT = 4;

export type CargoInfo = {
  /** seats' worth of gear (e.g. 2.5) */
  cargoSeats: number;
  /** whole seats the gear needs (sizes 1/2/4 pack perfectly, so this is exact) */
  seatsNeeded: number;
  /** gear seats that don't fit in the boot and take passenger seats */
  overflow: number;
  /** how many people still fit (driver included) */
  maxPeople: number;
  /** bundles without a size (not counted) */
  unknown: number;
  /** more people than fit next to the gear */
  tooMany: boolean;
};

export function cargoInfo(car: { seats: number; trunkSlots: number }, sizes: (BundleSize | null | undefined)[], people: number): CargoInfo {
  const units = sizes.reduce((sum, s) => sum + (s ? UNITS[s] : 0), 0);
  const seatsNeeded = Math.ceil(units / PER_SEAT);
  const overflow = Math.max(0, seatsNeeded - car.trunkSlots);
  const maxPeople = Math.max(0, car.seats - overflow);
  return {
    cargoSeats: units / PER_SEAT,
    seatsNeeded,
    overflow,
    maxPeople,
    unknown: sizes.filter((s) => !s).length,
    tooMany: people > maxPeople,
  };
}
