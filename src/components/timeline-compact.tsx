import { ArrowRight, Car } from "lucide-react";
import { phaseAccent } from "@/lib/phase";
import { stepIcon, stepStatus } from "@/lib/step-visual";
import { isDrive, type ComputedStep } from "@/lib/timeline";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { WeatherChip } from "@/components/weather";
import type { WeatherSlot } from "@/lib/weather-core";

/** Short run sheet for Napom: icon + time per step, travel as "→ place" with a car. */
export function TimelineCompact({
  steps,
  venueName,
  now,
  weather,
}: {
  steps: ComputedStep[];
  venueName: string;
  now: Date;
  weather?: Map<string, WeatherSlot> | null;
}) {
  const active = steps.filter((s) => s.start && s.skipReason === null);
  return (
    <ol className="flex flex-col gap-1 text-sm" data-testid="timeline-compact">
      {active.map((s) => {
        const status = stepStatus(s, now);
        if (isDrive(s.kind)) {
          const to = s.kind === "drive_out" ? venueName : "Próbaterem";
          return (
            <li key={s.id} className={cn("flex items-center gap-2 text-sky-800 dark:text-sky-300", status === "past" && "opacity-50")}>
              <span className="w-11 font-mono font-semibold tabular-nums">{formatTime(s.start!)}</span>
              <span className="flex size-6 items-center justify-center rounded-full bg-sky-600 text-white" aria-hidden>
                <Car className="size-3.5" />
              </span>
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                indulás <ArrowRight className="size-3.5" aria-hidden /> <span className="font-medium">{to}</span>
                {s.end && <span className="text-muted-foreground">(érk. {formatTime(s.end)})</span>}
              </span>
              {status === "now" && <span className="rounded-full bg-primary px-2 text-xs text-primary-foreground">úton</span>}
              {weather?.get(s.id) && <WeatherChip slot={weather.get(s.id)!} />}
            </li>
          );
        }
        const a = phaseAccent(s.kind);
        const Icon = stepIcon[s.kind];
        return (
          <li key={s.id} className={cn("flex items-center gap-2", s.kind === "show" && "font-semibold", status === "past" && "opacity-50")}>
            <span className={cn("w-11 font-mono tabular-nums", s.kind === "show" && a.text)}>{formatTime(s.start!)}</span>
            <span className={cn("flex size-6 items-center justify-center rounded-md border", a.soft, a.text, a.border)} aria-hidden>
              <Icon className="size-3.5" />
            </span>
            <span className="min-w-0 flex-1 truncate">{s.label}</span>
            {status === "now" && <span className="rounded-full bg-primary px-2 text-xs font-medium text-primary-foreground">most</span>}
            {weather?.get(s.id) && <WeatherChip slot={weather.get(s.id)!} className="font-normal" />}
          </li>
        );
      })}
    </ol>
  );
}
