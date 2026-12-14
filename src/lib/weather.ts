import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { GoogleApiError } from "./google";
import {
  DAILY_HORIZON_D,
  HOURLY_HORIZON_H,
  parseDays,
  parseHours,
  pickSlot,
  type GDay,
  type GHour,
  type WeatherSlot,
} from "./weather-core";

export type { WeatherSlot } from "./weather-core";
export type WeatherAt = { slot: WeatherSlot } | { status: "past" | "too_far" | "none" };

const BASE = "https://weather.googleapis.com/v1/forecast";
const HOUR_TTL_MIN = 60;
const DAY_TTL_MIN = 180;
const isFake = () => process.env.GOOGLE_MAPS_API_KEY === "fake";
export const weatherEnabled = () => Boolean(process.env.GOOGLE_MAPS_API_KEY);

type Pos = { lat: number; lng: number };

async function call<T>(path: string, pos: Pos, params: Record<string, string>): Promise<T> {
  const q = new URLSearchParams({
    key: process.env.GOOGLE_MAPS_API_KEY!,
    "location.latitude": String(pos.lat),
    "location.longitude": String(pos.lng),
    languageCode: "hu",
    ...params,
  });
  const res = await fetch(`${BASE}/${path}?${q}`, { cache: "no-store" });
  const body = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new GoogleApiError(body.error?.message ?? `Weather API ${res.status}`);
  return body;
}

async function fetchHours(pos: Pos): Promise<WeatherSlot[]> {
  // 24 hours per page; two pages cover the hourly horizon.
  const all: GHour[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 2; page++) {
    const r = await call<{ forecastHours?: GHour[]; nextPageToken?: string }>("hours:lookup", pos, {
      hours: "48",
      pageSize: "24",
      ...(pageToken ? { pageToken } : {}),
    });
    all.push(...(r.forecastHours ?? []));
    pageToken = r.nextPageToken;
    if (!pageToken) break;
  }
  return parseHours(all);
}

async function fetchDays(pos: Pos): Promise<WeatherSlot[]> {
  const r = await call<{ forecastDays?: GDay[] }>("days:lookup", pos, { days: "10", pageSize: "10" });
  return parseDays(r.forecastDays ?? []);
}

/** Deterministic made-up forecast for local development (GOOGLE_MAPS_API_KEY=fake). */
function fakeSlots(kind: "hour" | "day"): WeatherSlot[] {
  const startHour = Math.floor(Date.now() / 3600_000);
  const slot = (start: number, hours: number, k: WeatherSlot["kind"]): WeatherSlot => {
    const h = start % 24;
    const rainy = start % 5 === 0;
    return {
      start: new Date(start * 3600_000).toISOString(),
      end: new Date((start + hours) * 3600_000).toISOString(),
      kind: k,
      text: rainy ? "Eső (teszt)" : "Felhős (teszt)",
      icon: null,
      type: rainy ? "RAIN" : "CLOUDY",
      temp: Math.round((8 + 6 * Math.sin(((h - 9) / 24) * 2 * Math.PI)) * 10) / 10,
      precip: rainy ? 80 : 10,
      precipType: "RAIN",
      qpfMm: rainy ? 2 : 0,
      windKmh: 12,
      gustKmh: 20,
      thunder: 0,
    };
  };
  if (kind === "hour") return Array.from({ length: 48 }, (_, i) => slot(startHour + i, 1, "hour"));
  const day0 = startHour - (startHour % 12);
  return Array.from({ length: 20 }, (_, i) => slot(day0 + i * 12, 12, i % 2 ? "night" : "day"));
}

async function cached(kind: "hour" | "day", pos: Pos): Promise<WeatherSlot[]> {
  // ~1 km grid: the forecast does not change within it.
  const key = `${kind}|${pos.lat.toFixed(2)}|${pos.lng.toFixed(2)}`;
  const ttl = (kind === "hour" ? HOUR_TTL_MIN : DAY_TTL_MIN) * 60_000;
  const [hit] = await db.select().from(schema.weatherCache).where(eq(schema.weatherCache.key, key));
  if (hit && Date.now() - hit.fetchedAt.getTime() < ttl) return JSON.parse(hit.data) as WeatherSlot[];
  const slots = isFake() ? fakeSlots(kind) : kind === "hour" ? await fetchHours(pos) : await fetchDays(pos);
  const row = { key, data: JSON.stringify(slots), fetchedAt: new Date() };
  await db.insert(schema.weatherCache).values(row).onConflictDoUpdate({ target: schema.weatherCache.key, set: row });
  return slots;
}

/**
 * Forecast at a place for several moments of the day. Hourly within ~2 days, the day / night
 * half of the daily forecast up to ~10 days, nothing beyond. Throws GoogleApiError on API errors.
 */
export async function forecastAt(pos: Pos, times: Date[]): Promise<WeatherAt[]> {
  const now = Date.now();
  const ahead = times.map((t) => (t.getTime() - now) / 3600_000);
  const needHours = ahead.some((h) => h > -1 && h <= HOURLY_HORIZON_H);
  const needDays = ahead.some((h) => h > HOURLY_HORIZON_H && h <= DAILY_HORIZON_D * 24);
  const [hours, days] = await Promise.all([
    needHours ? cached("hour", pos) : Promise.resolve([]),
    needDays ? cached("day", pos) : Promise.resolve([]),
  ]);
  return times.map((t, i): WeatherAt => {
    if (ahead[i] < -1) return { status: "past" };
    if (ahead[i] > DAILY_HORIZON_D * 24) return { status: "too_far" };
    const slot = pickSlot([...hours, ...days], t);
    return slot ? { slot } : { status: "none" };
  });
}
