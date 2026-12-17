import { describe, expect, it } from "vitest";
import { buildContents, duplicateItems, groupSame, insideAny } from "./gear-tree";

const contents = buildContents([
  { containerId: "drumcase", itemId: "pedal" },
  { containerId: "drumcase", itemId: "cable" },
  { containerId: "cablebag", itemId: "cable" },
]);

describe("gear tree", () => {
  it("maps both ways", () => {
    expect(contents.byContainer.get("drumcase")).toEqual(["pedal", "cable"]);
    expect(contents.byItem.get("cable")).toEqual(["drumcase", "cablebag"]);
  });

  it("finds an item in two picked containers", () => {
    expect(duplicateItems(["drumcase", "cablebag"], contents)).toEqual([{ itemId: "cable", sources: ["drumcase", "cablebag"] }]);
  });

  it("finds an item picked on its own and inside a picked container", () => {
    expect(duplicateItems(["pedal", "drumcase"], contents)).toEqual([{ itemId: "pedal", sources: ["pedal", "drumcase"] }]);
  });

  it("is quiet when nothing repeats", () => {
    expect(duplicateItems(["drumcase", "guitar"], contents)).toEqual([]);
    expect(duplicateItems(["cablebag", "pedal"], contents)).toEqual([]);
  });

  it("knows when an item travels inside a container", () => {
    expect(insideAny("cable", new Set(["cablebag"]), contents)).toBe(true);
    expect(insideAny("pedal", new Set(["cablebag"]), contents)).toBe(false);
  });
});

import { shortAddress } from "./labels";
describe("shortAddress", () => {
  it("drops postcode and country", () => {
    expect(shortAddress("Budapest, Fő utca 1, 1011 Magyarország")).toBe("Budapest, Fő utca 1");
    expect(shortAddress("3530 Miskolc, Széchenyi u. 5, Hungary")).toBe("Miskolc, Széchenyi u. 5");
    expect(shortAddress("Miskolc, Széchenyi István út 107, 3525")).toBe("Miskolc, Széchenyi István út 107");
  });
});

import { splitAddress } from "./labels";
describe("splitAddress", () => {
  it("city first, then street and number", () => {
    expect(splitAddress("Budapest, Fő utca 1, 1011 Magyarország")).toEqual({ city: "Budapest", street: "Fő utca 1" });
    expect(splitAddress("Fő utca 1, 1011 Budapest, Hungary")).toEqual({ city: "Budapest", street: "Fő utca 1" });
    expect(splitAddress("Miskolc")).toEqual({ city: "Miskolc", street: null });
    expect(splitAddress("Szentendre, Fő tér, 2000 Magyarország")).toEqual({ city: "Szentendre", street: "Fő tér" });
  });
});

describe("groupSame", () => {
  it("merges items with the same name, keeping the first one's picture", () => {
    const g = groupSame([
      { name: "SM57", pictureId: "a" },
      { name: "XLR kábel", pictureId: null },
      { name: "sm57 ", pictureId: "b" },
      { name: "XLR  kábel", pictureId: null },
      { name: "Gitár", pictureId: null },
    ]);
    expect(g.map((x) => [x.item.name, x.item.pictureId, x.count])).toEqual([
      ["SM57", "a", 2],
      ["XLR kábel", null, 2],
      ["Gitár", null, 1],
    ]);
  });
});
