import type { ReactNode } from "react";
import { CloudSun, Droplets, TriangleAlert } from "lucide-react";
import { formatTime } from "@/lib/time";
import { timelineWeather, type TimelineWeather } from "@/lib/weather";
import { weatherFlags, type WeatherPlace, type WeatherSlot } from "@/lib/weather-core";
import { cn } from "@/lib/utils";

type Pos = { lat: number; lng: number };

/** Small forecast chip beside a timeline step: icon, temperature, rain chance; amber when it warns. */
export function WeatherChip({ slot, className, size = "sm" }: { slot: WeatherSlot; className?: string; size?: "sm" | "lg" }) {
  const lg = size === "lg";
  const flags = weatherFlags(slot);
  const rain = slot.precip != null && slot.precip >= 30 ? slot.precip : null;
  const coarse = slot.kind !== "hour";
  const label = [
    slot.temp != null ? `${Math.round(slot.temp)} °C` : null,
    slot.text,
    slot.precip != null ? `csapadék ${slot.precip}%` : null,
    slot.gustKmh != null && slot.gustKmh >= 50 ? `széllökés ${Math.round(slot.gustKmh)} km/h` : null,
    coarse ? (slot.kind === "day" ? "napi előrejelzés, napközben" : "napi előrejelzés, éjjel") : null,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <span
      className={cn(
        "shrink-0 border tabular-nums",
        lg
          ? "flex w-14 flex-col items-center rounded-lg px-1 py-1 text-sm leading-tight"
          : "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs",
        flags.length
          ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
          : "border-transparent bg-muted/60 text-muted-foreground",
        coarse && "border-dashed",
        className,
      )}
      title={label}
      aria-label={`Időjárás: ${label}`}
      role="img"
      data-testid="weather-chip"
    >
      {slot.icon ? (
        // Google's icon set; plain <img>: tiny remote SVGs, no optimisation needed.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`${slot.icon}.svg`} alt="" width={lg ? 28 : 18} height={lg ? 28 : 18} className={lg ? "size-7" : "size-[18px]"} />
      ) : (
        <CloudSun className={lg ? "size-6" : "size-3.5"} aria-hidden />
      )}
      {slot.temp != null && <span className="font-medium">{Math.round(slot.temp)}°</span>}
      {rain != null && (
        <span className={cn("inline-flex items-center text-sky-700 dark:text-sky-400", lg ? "text-xs" : "ml-0.5")}>
          <Droplets className="size-3" aria-hidden />
          {rain}%
        </span>
      )}
    </span>
  );
}

/** One line above the run sheet: what to watch out for, or why there is no forecast yet. */
export function WeatherSummary({ weather, labelOf }: { weather: TimelineWeather | null; labelOf: (stepId: string) => string }) {
  if (!weather) return null;
  if (weather.note) {
    return (
      <p className="mb-2 text-xs text-muted-foreground" data-testid="weather-note">
        {weather.note}
      </p>
    );
  }
  if (!weather.warnings.length) return null;
  // Group by warning: "eső: Bontás 22:00, Kipakolás 23:30".
  const byFlag = new Map<string, string[]>();
  for (const w of weather.warnings) for (const f of w.flags) byFlag.set(f, [...(byFlag.get(f) ?? []), `${labelOf(w.stepId)} ${formatTime(w.at)}`]);
  return (
    <div
      className="mb-2 flex gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
      data-testid="weather-warnings"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>
        {[...byFlag].map(([flag, where]) => (
          <div key={flag}>
            <span className="font-medium capitalize">{flag}:</span> {where.join(", ")}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Loads the forecast for the day's steps and hands it to `children`. Wrap it in <Suspense> with
 * `children(null)` as fallback, so the run sheet shows at once and the weather streams in.
 */
export async function WithWeather({
  steps,
  places,
  children,
}: {
  steps: Parameters<typeof timelineWeather>[0];
  places: Record<WeatherPlace, Pos | null>;
  children: (weather: TimelineWeather | null) => ReactNode;
}) {
  return children(await timelineWeather(steps, places));
}
