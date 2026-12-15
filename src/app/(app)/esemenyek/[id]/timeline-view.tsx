import { Fragment } from "react";
import { AlertTriangle, Coffee, MapPin } from "lucide-react";
import { stepStatus } from "@/lib/step-visual";
import { isDrive, type ComputedStep, type TimelineWarning } from "@/lib/timeline";
import type { WeatherSlot } from "@/lib/weather-core";
import { formatDayLong, formatDuration, sameLocalDay } from "@/lib/time";
import { DriveConnector, StepCard } from "./step-row";

function PlaceHeader({ name }: { name: string }) {
  return (
    <li className="flex items-center gap-1.5 pt-1 pl-[4.25rem] text-xs font-semibold tracking-wide text-muted-foreground uppercase">
      <MapPin className="size-3.5" aria-hidden /> {name}
    </li>
  );
}

/**
 * The day as a run sheet: cards for what happens at a place, arrows with a car between places,
 * place headers, free time and clashes in between, and "Most" on the step happening now.
 */
export function TimelineView({
  steps,
  warnings,
  startPlace,
  venueName,
  now,
  weather,
}: {
  steps: ComputedStep[];
  warnings: TimelineWarning[];
  /** where the day starts ("Próbaterem", a previous venue, a hotel) */
  startPlace: string;
  venueName: string;
  now: Date;
  /** forecast per step id (only where it changes) */
  weather?: Map<string, WeatherSlot> | null;
}) {
  const after = new Map(warnings.flatMap((w) => (w.type === "no_show" ? [] : [[w.stepId, w] as const])));
  // Walk the day once: where we are before each travel step, and where the date changes.
  const items: { step: ComputedStep; from: string; to: string | null; dayHeader: Date | null }[] = [];
  let place = startPlace;
  let lastDay: Date | null = null;
  for (const s of steps) {
    const dayHeader = s.start && lastDay && !sameLocalDay(lastDay, s.start) ? s.start : null;
    if (s.start) lastDay = s.start;
    const from = place;
    const to = isDrive(s.kind) ? (s.kind === "drive_out" ? venueName : "Próbaterem") : null;
    if (to && s.skipReason === null) place = to;
    items.push({ step: s, from, to, dayHeader });
  }
  return (
    <ol className="flex flex-col gap-1.5" data-testid="timeline">
      <PlaceHeader name={startPlace} />
      {items.map(({ step: s, from, to, dayHeader }) => {
        const status = stepStatus(s, now);
        const w = after.get(s.id);
        return (
          <Fragment key={s.id}>
            {dayHeader && <li className="pt-2 pl-[4.25rem] text-xs font-medium text-muted-foreground capitalize">{formatDayLong(dayHeader)}</li>}
            {to ? (
              <>
                <DriveConnector step={s} from={from} to={to} status={status} weather={weather?.get(s.id)} />
                {s.skipReason === null && <PlaceHeader name={to} />}
              </>
            ) : (
              <StepCard step={s} status={status} weather={weather?.get(s.id)} />
            )}
            {w?.type === "gap" && (
              <li className="flex items-center gap-3 px-3 text-xs text-muted-foreground" data-testid="gap">
                <span className="w-14 shrink-0" />
                <span className="flex w-8 justify-center" aria-hidden>
                  <Coffee className="size-3.5" />
                </span>
                <span>{formatDuration(w.minutes)} szabad</span>
              </li>
            )}
            {w?.type === "overlap" && (
              <li className="flex items-center gap-3 rounded-lg bg-red-50 px-3 py-1 text-xs text-red-800 dark:bg-red-950/40 dark:text-red-300" data-testid="overlap">
                <span className="w-14 shrink-0" />
                <span className="flex w-8 justify-center" aria-hidden>
                  <AlertTriangle className="size-3.5" />
                </span>
                <span>{formatDuration(w.minutes)} ütközés: a következő lépés előbb kezdődik, mint hogy ez véget érne</span>
              </li>
            )}
          </Fragment>
        );
      })}
    </ol>
  );
}
