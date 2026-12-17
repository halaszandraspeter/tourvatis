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
  /** DRIVE with waypoints: let Google reorder the waypoints for the shortest trip. */
  optimizeOrder?: boolean;
};

export type RouteResult = {
  minutes: number;
  distanceKm: number;
  /**
   * Minutes from the start to each waypoint, in the order the waypoints were GIVEN
   * (even when Google reordered them).
   */
  waypointOffsets: number[];
  /** Visiting order as indices into the given waypoints (identity when not optimized). */
  order: number[];
} | null;

const CACHE_TTL_MS = 7 * 24 * 3600_000;
/**
 * How finely the departure time matters, per way of travel: timetables change every few minutes,
 * traffic by the hour, walking and cycling not at all. A coarser slot asks Google less often.
 */
const BUCKET_MS: Record<RouteRequest["mode"], number | null> = {
  TRANSIT: 15 * 60_000,
  DRIVE: 60 * 60_000,
  TWO_WHEELER: 60 * 60_000,
  WALK: null,
  BICYCLE: null,
};
const timeless = (r: RouteRequest) => BUCKET_MS[r.mode] == null;

const isFake = () => process.env.GOOGLE_MAPS_API_KEY === "fake";
export const routingEnabled = () => Boolean(process.env.GOOGLE_MAPS_API_KEY);

function cacheKey(r: RouteRequest) {
  const round = (p: LatLng) => [p.lat.toFixed(5), p.lng.toFixed(5)];
  const size = BUCKET_MS[r.mode];
  const bucket = (d?: Date | null) => (d && size ? Math.floor(d.getTime() / size) : null);
  const raw = JSON.stringify({
    o: round(r.origin),
    d: round(r.destination),
    w: (r.waypoints ?? []).map(round),
    m: r.mode,
    dep: bucket(r.departAt),
    arr: bucket(r.arriveBy),
    opt: Boolean(r.optimizeOrder),
    fake: isFake(),
  });
  return createHash("sha256").update(raw).digest("hex");
}

/** Fake provider for local development and tests: straight-line distance × detour factor at a fixed speed. */
function fakeRoute(r: RouteRequest): RouteResult {
  const kmh = { DRIVE: 70, TRANSIT: 35, BICYCLE: 15, WALK: 5, TWO_WHEELER: 65 }[r.mode];
  const wps = r.waypoints ?? [];
  const order = wps.map((_, i) => i); // the fake provider never reorders
  const pts = [r.origin, ...order.map((i) => wps[i]), r.destination];
  const legsSec: number[] = [];
  let km = 0;
  for (let i = 1; i < pts.length; i++) {
    const legKm = haversineKm(pts[i - 1], pts[i]) * 1.3;
    km += legKm;
    legsSec.push((legKm / kmh) * 3600);
  }
  return fromLegs(legsSec, km * 1000, order);
}

/** Build a result from per-leg seconds in VISITING order. */
function fromLegs(legsSec: number[], distanceM: number, order: number[]): NonNullable<RouteResult> {
  const total = legsSec.reduce((a, b) => a + b, 0);
  const offsets: number[] = new Array(order.length);
  let acc = 0;
  order.forEach((wpIndex, visit) => {
    acc += legsSec[visit] ?? 0;
    offsets[wpIndex] = Math.round(acc / 60);
  });
  return {
    minutes: Math.max(1, Math.round(total / 60)),
    distanceKm: Math.round(distanceM / 100) / 10,
    waypointOffsets: offsets,
    order,
  };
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
  if (withTime && !timeless(r)) {
    // Google rejects past timestamps; only send times that are in the future.
    if (r.mode === "TRANSIT" && r.arriveBy && r.arriveBy.getTime() > now) body.arrivalTime = r.arriveBy.toISOString();
    if (r.mode !== "TRANSIT" && r.departAt && r.departAt.getTime() > now + 60_000) {
      body.departureTime = r.departAt.toISOString();
    }
  }
  if (r.mode === "DRIVE" || r.mode === "TWO_WHEELER") body.routingPreference = body.departureTime ? "TRAFFIC_AWARE" : "TRAFFIC_UNAWARE";
  if (r.mode === "DRIVE" && r.optimizeOrder && (r.waypoints?.length ?? 0) > 1) body.optimizeWaypointOrder = true;

  const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY!,
      "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.legs.duration,routes.optimizedIntermediateWaypointIndex",
    },
    body: JSON.stringify(body),
    // A slow answer must not hold up saving a change.
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Routes API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as {
    routes?: {
      duration?: string;
      distanceMeters?: number;
      legs?: { duration?: string }[];
      optimizedIntermediateWaypointIndex?: number[];
    }[];
  };
  const route = json.routes?.[0];
  if (!route?.duration) return null;
  const n = r.waypoints?.length ?? 0;
  const identity = Array.from({ length: n }, (_, i) => i);
  const optimized = route.optimizedIntermediateWaypointIndex;
  const order = optimized && optimized.length === n && optimized.every((i) => i >= 0) ? optimized : identity;
  const legsSec = route.legs?.length ? route.legs.map((l) => parseInt(l.duration ?? "0", 10)) : [parseInt(route.duration, 10)];
  return fromLegs(legsSec, route.distanceMeters ?? 0, order);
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
    if (hit && Date.now() - hit.fetchedAt.getTime() < CACHE_TTL_MS && hit.extra) {
      return hit.durationSec == null ? null : (JSON.parse(hit.extra) as NonNullable<RouteResult>);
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
    extra: JSON.stringify(result),
    fetchedAt: new Date(),
  };
  await db.insert(schema.routeCache).values(row).onConflictDoUpdate({ target: schema.routeCache.key, set: row });
  return result;
}
