import { describe, expect, it } from "vitest";
import { parseDays, parseHours, pickSlot, weatherFlags } from "./weather-core";

const hour = (start: string, end: string, extra: object = {}) => ({
  interval: { startTime: start, endTime: end },
  weatherCondition: { iconBaseUri: "https://x/cloudy", description: { text: "Felhős" }, type: "CLOUDY" },
  temperature: { degrees: 7.4 },
  precipitation: { probability: { percent: 10, type: "RAIN" }, qpf: { quantity: 0 } },
  wind: { speed: { value: 11 }, gust: { value: 16 } },
  thunderstormProbability: 0,
  ...extra,
});

describe("weather", () => {
  const hours = parseHours([hour("2026-12-14T19:00:00Z", "2026-12-14T20:00:00Z"), hour("2026-12-14T20:00:00Z", "2026-12-14T21:00:00Z", { temperature: { degrees: 5 } })]);
  const days = parseDays([
    {
      daytimeForecast: { ...hour("2026-12-14T06:00:00Z", "2026-12-14T18:00:00Z") },
      nighttimeForecast: { ...hour("2026-12-14T18:00:00Z", "2026-12-15T06:00:00Z"), precipitation: { probability: { percent: 70, type: "SNOW" } } },
      maxTemperature: { degrees: 4.3 },
      minTemperature: { degrees: -5 },
    },
  ]);

  it("parses hourly slots", () => {
    expect(hours).toHaveLength(2);
    expect(hours[0]).toMatchObject({ kind: "hour", text: "Felhős", temp: 7.4, precip: 10, windKmh: 11, gustKmh: 16 });
  });

  it("parses day and night halves with min/max", () => {
    expect(days.map((d) => [d.kind, d.temp])).toEqual([["day", 4.3], ["night", -5]]);
  });

  it("prefers the hourly slot covering the time", () => {
    const t = new Date("2026-12-14T20:30:00Z");
    expect(pickSlot([...days, ...hours], t)?.temp).toBe(5);
    expect(pickSlot(days, t)?.kind).toBe("night");
    expect(pickSlot(hours, new Date("2026-12-15T10:00:00Z"))).toBeNull();
  });

  it("flags snow and frost", () => {
    expect(weatherFlags(days[1])).toEqual(["havazás", "fagy"]);
    expect(weatherFlags(hours[0])).toEqual([]);
  });
});
