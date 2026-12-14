import { Suspense } from "react";
import { CloudSun, Wind } from "lucide-react";
import { GoogleApiError } from "@/lib/google";
import { formatTime } from "@/lib/time";
import type { ComputedStep } from "@/lib/timeline";
import { forecastAt, weatherEnabled, type WeatherAt } from "@/lib/weather";
import { weatherFlags } from "@/lib/weather-core";

type Point = { label: string; at: Date };

/** The moments at the venue where the weather matters: arrival / load-in, the show, packing up. */
export function venueWeatherPoints(steps: ComputedStep[]): Point[] {
  const at = (kind: string) => steps.find((s) => s.kind === kind && s.skipReason === null && s.start)?.start ?? null;
  const points: Point[] = [];
  const arrive = at("load_in") ?? at("soundcheck");
  if (arrive) points.push({ label: "Érkezés", at: arrive });
  const show = at("show");
  if (show) points.push({ label: "Koncert", at: show });
  const out = at("load_out");
  if (out) points.push({ label: "Bontás", at: out });
  return points;
}

const temp = (t: number | null) => (t == null ? "" : `${Math.round(t)} °C`);

function Cell({ point, w }: { point: Point; w: WeatherAt }) {
  if (!("slot" in w)) return null;
  const s = w.slot;
  // "erős szél" is replaced by the actual gust speed.
  const windy = (s.gustKmh ?? 0) >= 50;
  const warnings = [...weatherFlags(s).filter((f) => f !== "erős szél"), ...(windy ? [`széllökés ${Math.round(s.gustKmh!)} km/h`] : [])];
  return (
    <li className="flex min-w-0 items-center gap-2" data-testid="weather-cell">
      {s.icon ? (
        // Google's icon set; plain <img>: tiny remote SVGs, no optimisation needed.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`${s.icon}.svg`} alt="" width={28} height={28} className="size-7 shrink-0" />
      ) : (
        <CloudSun className="size-6 shrink-0 text-muted-foreground" />
      )}
      <div className="min-w-0 leading-tight">
        <div className="text-xs text-muted-foreground">
          {point.label} {formatTime(point.at)}
          {s.kind !== "hour" && <span title="Napi előrejelzés, pontatlanabb"> · {s.kind === "day" ? "napközben" : "éjjel"}</span>}
        </div>
        <div className="truncate">
          <span className="font-medium">{temp(s.temp)}</span> {s.text}
          {s.precip != null && s.precip >= 20 && <span className="text-muted-foreground"> · {s.precip}%</span>}
        </div>
        {warnings.length > 0 && (
          <div className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
            {windy && <Wind className="size-3" />}
            {warnings.join(", ")}
          </div>
        )}
      </div>
    </li>
  );
}

async function WeatherInner({ lat, lng, points, place }: { lat: number; lng: number; points: Point[]; place: string }) {
  let results: WeatherAt[];
  try {
    results = await forecastAt({ lat, lng }, points.map((p) => p.at));
  } catch (e) {
    console.error(e);
    const msg = e instanceof GoogleApiError ? e.message : "nem sikerült lekérni";
    return <p className="text-xs text-muted-foreground">Időjárás: {msg}</p>;
  }
  if (results.every((r) => "status" in r && r.status === "past")) return null;
  if (results.every((r) => "status" in r)) {
    const far = results.some((r) => "status" in r && r.status === "too_far");
    return (
      <p className="text-xs text-muted-foreground" data-testid="weather-note">
        Időjárás ({place}): {far ? "az előrejelzés kb. 10 nappal előtte jelenik meg." : "nincs adat."}
      </p>
    );
  }
  return (
    <div data-testid="weather">
      <div className="mb-1 text-xs font-medium text-muted-foreground">Időjárás · {place}</div>
      <ul className="grid gap-2 sm:grid-cols-3">
        {points.map((p, i) => (
          <Cell key={p.label} point={p} w={results[i]} />
        ))}
      </ul>
    </div>
  );
}

/** Weather at the venue for the key moments of the day. Renders nothing without coordinates or key. */
export function VenueWeather({
  venue,
  steps,
  className,
}: {
  venue: { name: string; lat: number | null; lng: number | null } | null;
  steps: ComputedStep[];
  className?: string;
}) {
  if (!weatherEnabled() || !venue || venue.lat == null || venue.lng == null) return null;
  const points = venueWeatherPoints(steps);
  if (!points.length) return null;
  return (
    <div className={className}>
      <Suspense fallback={<p className="text-xs text-muted-foreground">Időjárás betöltése…</p>}>
        <WeatherInner lat={venue.lat} lng={venue.lng} points={points} place={venue.name} />
      </Suspense>
    </div>
  );
}
