import { Car } from "lucide-react";
import { phaseAccent } from "@/lib/phase";
import { stepIcon, stepStatus } from "@/lib/step-visual";
import { isDrive, type ComputedStep } from "@/lib/timeline";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { WeatherChip } from "@/components/weather";
import type { WeatherSlot } from "@/lib/weather-core";

const TIME = "w-12 shrink-0 text-right font-mono tabular-nums";
const NODE = "relative flex w-8 shrink-0 justify-center";

/** Short run sheet for Napom, on the same spine as the event page: cards, blue travel legs with a car. */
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
    <div className="relative">
      {/* spine: time (3rem) + gap (0.5rem) + half node (1rem) */}
      <span className="absolute top-4 bottom-4 left-[4.5rem] w-0.5 -translate-x-1/2 bg-border" aria-hidden />
      <ol className="relative flex flex-col text-sm" data-testid="timeline-compact">
        {active.map((s) => {
          const status = stepStatus(s, now);
          if (isDrive(s.kind)) {
            const to = s.kind === "drive_out" ? venueName : "Próbaterem";
            return (
              <li key={s.id} className={cn("flex items-center gap-2", status === "past" && "opacity-50")}>
                <span className={cn(TIME, "py-3 font-semibold text-sky-800 dark:text-sky-300")}>{formatTime(s.start!)}</span>
                <span className={cn(NODE, "self-stretch items-center")} aria-hidden>
                  <span className="absolute inset-y-0 left-1/2 w-1.5 -translate-x-1/2 rounded-full bg-sky-500 dark:bg-sky-600" />
                  <span className="relative flex size-7 items-center justify-center rounded-full bg-sky-600 text-white ring-4 ring-background">
                    <Car className="size-3.5" />
                  </span>
                </span>
                <span className="min-w-0 flex-1 text-sky-900 dark:text-sky-200">
                  indulás → <span className="font-medium">{to}</span>
                  {s.end && <span className="text-muted-foreground"> · érk. {formatTime(s.end)}</span>}
                  {status === "now" && <span className="ml-1.5 rounded-full bg-primary px-2 text-xs text-primary-foreground">úton</span>}
                </span>
              </li>
            );
          }
          const a = phaseAccent(s.kind);
          const Icon = stepIcon[s.kind];
          const show = s.kind === "show";
          return (
            <li key={s.id} className={cn("flex items-center gap-2 py-1", status === "past" && "opacity-50")}>
              <span className={cn(TIME, "text-base", show && cn("font-semibold", a.text))}>{formatTime(s.start!)}</span>
              <span className={NODE} aria-hidden>
                <span className="rounded-full bg-background">
                  <span
                    className={cn(
                      "flex size-8 items-center justify-center rounded-full border-2",
                      a.soft,
                      a.text,
                      a.border,
                      status === "now" && "ring-2 ring-primary ring-offset-2 ring-offset-background",
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                </span>
              </span>
              <span
                className={cn(
                  "flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-lg border bg-card px-3 py-1.5 shadow-xs",
                  show && cn("border-2 font-semibold", a.border, a.soft),
                  status === "now" && "border-primary",
                )}
              >
                <span className="flex min-w-0 flex-1 flex-col items-start text-base leading-snug">
                  {s.label}
                  {status === "now" && <span className="rounded-full bg-primary px-2 text-xs font-medium text-primary-foreground">most</span>}
                </span>
                {weather?.get(s.id) && <WeatherChip slot={weather.get(s.id)!} className="font-normal" />}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
