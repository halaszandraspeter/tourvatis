/** Pure parts of the weather forecast: parsing Google Weather answers and picking the slot for a time. */

export type WeatherSlot = {
  start: string;
  end: string;
  /** hour: hourly forecast; day / night: the halves of a daily forecast (coarser). */
  kind: "hour" | "day" | "night";
  text: string;
  /** Google icon base URI (append .svg). */
  icon: string | null;
  type: string | null;
  temp: number | null;
  tempMin?: number | null;
  tempMax?: number | null;
  /** Precipitation probability, percent. */
  precip: number | null;
  precipType: string | null;
  qpfMm: number | null;
  windKmh: number | null;
  gustKmh: number | null;
  thunder: number | null;
};

/* Minimal shapes of the Google Weather API answers we read. */
type GCondition = { iconBaseUri?: string; description?: { text?: string }; type?: string };
type GPrecip = { probability?: { percent?: number; type?: string }; qpf?: { quantity?: number } };
type GWind = { speed?: { value?: number }; gust?: { value?: number } };
type GPart = {
  interval?: { startTime?: string; endTime?: string };
  weatherCondition?: GCondition;
  precipitation?: GPrecip;
  wind?: GWind;
  thunderstormProbability?: number;
};
export type GHour = GPart & { temperature?: { degrees?: number } };
export type GDay = {
  daytimeForecast?: GPart;
  nighttimeForecast?: GPart;
  maxTemperature?: { degrees?: number };
  minTemperature?: { degrees?: number };
};

const n = (v: number | undefined) => (typeof v === "number" ? v : null);

function base(p: GPart, kind: WeatherSlot["kind"]): WeatherSlot | null {
  if (!p.interval?.startTime || !p.interval.endTime) return null;
  return {
    start: p.interval.startTime,
    end: p.interval.endTime,
    kind,
    text: p.weatherCondition?.description?.text ?? "",
    icon: p.weatherCondition?.iconBaseUri ?? null,
    type: p.weatherCondition?.type ?? null,
    temp: null,
    precip: n(p.precipitation?.probability?.percent),
    precipType: p.precipitation?.probability?.type ?? null,
    qpfMm: n(p.precipitation?.qpf?.quantity),
    windKmh: n(p.wind?.speed?.value),
    gustKmh: n(p.wind?.gust?.value),
    thunder: n(p.thunderstormProbability),
  };
}

export function parseHours(hours: GHour[]): WeatherSlot[] {
  return hours.flatMap((h) => {
    const s = base(h, "hour");
    return s ? [{ ...s, temp: n(h.temperature?.degrees) }] : [];
  });
}

export function parseDays(days: GDay[]): WeatherSlot[] {
  return days.flatMap((d) => {
    const tempMax = n(d.maxTemperature?.degrees);
    const tempMin = n(d.minTemperature?.degrees);
    const out: WeatherSlot[] = [];
    const day = d.daytimeForecast && base(d.daytimeForecast, "day");
    const night = d.nighttimeForecast && base(d.nighttimeForecast, "night");
    if (day) out.push({ ...day, temp: tempMax, tempMin, tempMax });
    if (night) out.push({ ...night, temp: tempMin, tempMin, tempMax });
    return out;
  });
}

/** The most precise slot covering `t`: an hourly one if there is one, else the day / night half. */
export function pickSlot(slots: WeatherSlot[], t: Date): WeatherSlot | null {
  const ms = t.getTime();
  const covering = slots.filter((s) => Date.parse(s.start) <= ms && ms < Date.parse(s.end));
  return covering.find((s) => s.kind === "hour") ?? covering[0] ?? null;
}

/** Hourly forecasts reach ~48 h in two pages; daily ones 10 days. */
export const HOURLY_HORIZON_H = 47;
export const DAILY_HORIZON_D = 9.5;

/** Short warnings worth showing (rain while packing, storm, strong wind, frost). */
export function weatherFlags(s: WeatherSlot): string[] {
  const f: string[] = [];
  if ((s.thunder ?? 0) >= 30) f.push("zivatar");
  if ((s.precip ?? 0) >= 50) f.push(s.precipType === "SNOW" ? "havazás" : "eső");
  if ((s.gustKmh ?? 0) >= 50) f.push("erős szél");
  if (s.temp != null && s.temp <= 0) f.push("fagy");
  return f;
}

/** Where the band is during a step: the start point, the venue, or back at the practice room. */
export type WeatherPlace = "start" | "venue" | "home";
export type WeatherMoment = { stepId: string; place: WeatherPlace; at: Date };

type MomentStep = { id: string; kind: string; start: Date | null; end: Date | null; skipReason: unknown };

/**
 * One moment per step: its start at the place it happens. A travel step gets the weather at its
 * destination on arrival. Skipped steps and steps without a time get none.
 */
export function weatherMoments(steps: MomentStep[]): WeatherMoment[] {
  const out: WeatherMoment[] = [];
  let place: WeatherPlace = "start";
  for (const s of steps) {
    if (s.skipReason !== null || !s.start) continue;
    if (s.kind === "drive_out" || s.kind === "drive_back") {
      place = s.kind === "drive_out" ? "venue" : "home";
      if (s.end) out.push({ stepId: s.id, place, at: s.end });
      continue;
    }
    out.push({ stepId: s.id, place, at: s.start });
  }
  return out;
}

/**
 * Keep a forecast only where it changes: the same forecast slot at the same place as the step
 * before is not repeated, so the run sheet stays calm.
 */
export function changedOnly(moments: WeatherMoment[], slots: (WeatherSlot | null)[]): Map<string, WeatherSlot> {
  const out = new Map<string, WeatherSlot>();
  let last = "";
  moments.forEach((m, i) => {
    const s = slots[i];
    if (!s) return;
    const key = `${m.place}|${s.start}|${s.kind}`;
    if (key !== last) out.set(m.stepId, s);
    last = key;
  });
  return out;
}
