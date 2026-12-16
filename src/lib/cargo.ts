/**
 * Rough "does it fit" maths for a car. Space is counted in seats: the boot holds `trunkSlots`
 * seats' worth (halves allowed, e.g. 2.5), and one seat holds 1 large, 2 medium or 4 small
 * things; an extra large takes one and a half seats. Only what is packed on its own counts:
 * items inside a container are covered by the container's size. Only informative — the app
 * never stops anyone from packing more.
 */
import type { BundleSize } from "@/db/schema";

const UNITS: Record<BundleSize, number> = { small: 1, medium: 2, large: 4, xlarge: 6 };
const PER_SEAT = 4;

export type CargoInfo = {
  /** seats' worth of gear (e.g. 2.5) */
  cargoSeats: number;
  /** whole seats the gear needs */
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
  const cargoSeats = units / PER_SEAT;
  const seatsNeeded = Math.ceil(cargoSeats);
  // Whatever doesn't fit in the boot takes whole passenger seats.
  const overflow = Math.max(0, Math.ceil(cargoSeats - car.trunkSlots - 1e-9));
  const maxPeople = Math.max(0, car.seats - overflow);
  return {
    cargoSeats,
    seatsNeeded,
    overflow,
    maxPeople,
    unknown: sizes.filter((s) => !s).length,
    tooMany: people > maxPeople,
  };
}
