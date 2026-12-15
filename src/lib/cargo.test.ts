import { describe, expect, it } from "vitest";
import { cargoInfo } from "./cargo";

const car = { seats: 5, trunkSlots: 2 };

describe("cargoInfo", () => {
  it("fits in the boot", () => {
    const r = cargoInfo(car, ["large", "medium", "medium"], 5);
    expect(r).toMatchObject({ cargoSeats: 2, seatsNeeded: 2, overflow: 0, maxPeople: 5, tooMany: false });
  });

  it("a large can't share its seat, two mediums can", () => {
    // 2 large = 2 seats, 1 medium = half a seat → 3 seats, 1 over the boot
    expect(cargoInfo(car, ["large", "large", "medium"], 4)).toMatchObject({ seatsNeeded: 3, overflow: 1, maxPeople: 4, tooMany: false });
  });

  it("smalls fill the gap next to a medium", () => {
    expect(cargoInfo(car, ["large", "medium", "small", "small"], 5)).toMatchObject({ cargoSeats: 2, seatsNeeded: 2, overflow: 0 });
  });

  it("warns when people and gear don't fit together", () => {
    const r = cargoInfo(car, ["large", "large", "large", "large"], 4);
    expect(r).toMatchObject({ overflow: 2, maxPeople: 3, tooMany: true });
  });

  it("ignores bundles without a size but counts them", () => {
    expect(cargoInfo(car, [null, "large", undefined], 2)).toMatchObject({ seatsNeeded: 1, unknown: 2 });
  });

  it("works with a car without boot room", () => {
    expect(cargoInfo({ seats: 2, trunkSlots: 0 }, ["small"], 2)).toMatchObject({ overflow: 1, maxPeople: 1, tooMany: true });
  });
});
