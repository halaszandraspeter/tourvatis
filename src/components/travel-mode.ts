import { Bike, Car, Footprints, Motorbike, TramFront } from "lucide-react";
import type { TravelMode } from "@/lib/labels";

/** One icon per way of getting somewhere (the Google Maps travel modes). */
export const modeIcon: Record<TravelMode, typeof Car> = {
  DRIVE: Car,
  TRANSIT: TramFront,
  BICYCLE: Bike,
  WALK: Footprints,
  TWO_WHEELER: Motorbike,
};
