import "server-only";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { TravelMode } from "./labels";

export type LatLng = { lat: number; lng: number };

export type RouteRequest = {
  origin: LatLng;
  destination: LatLng;
  waypoints?: LatLng[];
  mode: TravelMode;
  /** DRIVE/BICYCLE/WALK: leave at this time (traffic-aware for DRIVE when in the future). */
  departAt?: Date | null;
  /** TRANSIT: arrive by this time (uses real timetables). */
  arriveBy?: Date | null;
};

export type RouteResult = { minutes: number; distanceKm: number } | null;

const CACHE_TTL_MS = 7 * 24 * 3600_000;
const BUCKET_MS = 15 * 60_000;

const isFake = () => process.env.GOOGLE_MAPS_API_KEY === "fake";
export const routingEnabled = () => Boolean(process.env.GOOGLE_MAPS_API_KEY);

function cacheKey(r: RouteRequest) {
  const round = (p: LatLng) => [p.lat.toFixed(5), p.lng.toFixed(5)];
  const bucket = (d?: Date | null) => (d ? Math.floor(d.getTime() / BUCKET_MS) : null);
  const raw = JSON.stringify({
    o: round(r.origin),
    d: round(r.destination),
    w: (r.waypoints ?? []).map(round),
    m: r.mode,
    dep: bucket(r.departAt),
    arr: bucket(r.arriveBy),
    fake: isFake(),
  });
  return createHash("sha256").update(raw).digest("hex");
}

/** Fake provider for local development and tests: straight-line distance × detour factor at a fixed speed. */
function fakeRoute(r: RouteRequest): RouteResult {
  const pts = [r.origin, ...(r.waypoints ?? []), r.destination];
  let km = 0;
  for (let i = 1; i < pts.length; i++) km += haversineKm(pts[i - 1], pts[i]);
  km *= 1.3;
  const kmh = { DRIVE: 70, TRANSIT: 35, BICYCLE: 15, WALK: 5 }[r.mode];
  return { minutes: Math.max(1, Math.round((km / kmh) * 60)), distanceKm: Math.round(km * 10) / 10 };
}

export function haversineKm(a: LatLng, b: LatLng) {
  const R = 6371;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const waypoint = (p: LatLng) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });

async function callGoogle(r: RouteRequest, withTime: boolean): Promise<RouteResult> {
  const now = Date.now();
  const body: Record<string, unknown> = {
    origin: waypoint(r.origin),
    destination: waypoint(r.destination),
    travelMode: r.mode,
    languageCode: "hu",
    units: "METRIC",
  };
  if (r.waypoints?.length) body.intermediates = r.waypoints.map(waypoint);
  if (withTime) {
    // Google rejects past timestamps; only send times that are in the future.
    if (r.mode === "TRANSIT" && r.arriveBy && r.arriveBy.getTime() > now) body.arrivalTime = r.arriveBy.toISOString();
    if (r.mode !== "TRANSIT" && r.departAt && r.departAt.getTime() > now + 60_000) {
      body.departureTime = r.departAt.toISOString();
    }
  }
  if (r.mode === "DRIVE") body.routingPreference = body.departureTime ? "TRAFFIC_AWARE" : "TRAFFIC_UNAWARE";

  const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY!,
      "X-Goog-FieldMask": "routes.duration,routes.distanceMeters",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Routes API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as { routes?: { duration?: string; distanceMeters?: number }[] };
  const route = json.routes?.[0];
  if (!route?.duration) return null;
  const sec = parseInt(route.duration, 10);
  return { minutes: Math.max(1, Math.round(sec / 60)), distanceKm: Math.round((route.distanceMeters ?? 0) / 100) / 10 };
}

/**
 * Travel time in minutes, cached for 7 days per (route, mode, 15-minute time bucket).
 * `force` bypasses the cache (the "refresh" button). Returns null when no route exists.
 */
export async function computeRoute(r: RouteRequest, opts: { force?: boolean } = {}): Promise<RouteResult> {
  if (!routingEnabled()) return null;
  const key = cacheKey(r);
  if (!opts.force) {
    const [hit] = await db.select().from(schema.routeCache).where(eq(schema.routeCache.key, key));
    if (hit && Date.now() - hit.fetchedAt.getTime() < CACHE_TTL_MS) {
      return hit.durationSec == null ? null : { minutes: Math.round(hit.durationSec / 60), distanceKm: (hit.distanceM ?? 0) / 1000 };
    }
  }

  let result: RouteResult;
  if (isFake()) {
    result = fakeRoute(r);
  } else {
    // Timetables/traffic may be unavailable far ahead: fall back to a time-less route.
    result = (await callGoogle(r, true)) ?? (await callGoogle(r, false));
  }

  const row = {
    key,
    durationSec: result ? result.minutes * 60 : null,
    distanceM: result ? Math.round(result.distanceKm * 1000) : null,
    fetchedAt: new Date(),
  };
  await db.insert(schema.routeCache).values(row).onConflictDoUpdate({ target: schema.routeCache.key, set: row });
  return result;
}
