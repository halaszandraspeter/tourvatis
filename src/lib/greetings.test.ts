import { describe, expect, it } from "vitest";
import { JOKES, greetingJoke, jokesFor } from "./greetings";

describe("greeting jokes", () => {
  it("fit on one phone line", () => {
    for (const [who, list] of Object.entries(JOKES)) {
      for (const j of list) expect(j.length, `${who}: ${j}`).toBeLessThanOrEqual(38);
    }
  });
  it("Bálint's are very short", () => {
    for (const j of JOKES.bálint) expect(j.length, j).toBeLessThanOrEqual(32);
  });
  it("go by first name", () => {
    expect(jokesFor("Bálint")).toBe(JOKES.bálint);
    expect(jokesFor("ádám kovács")).toBe(JOKES.ádám);
    expect(jokesFor("Mátyás")).toBe(JOKES.matyi);
    expect(jokesFor("Anna")).toEqual([]);
    expect(greetingJoke("Anna", 0.5)).toBeNull();
    expect(greetingJoke("Andor", 0.999)).toBe(JOKES.andor.at(-1));
  });
});
