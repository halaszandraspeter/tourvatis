import { ArrowDown, Car, ChevronDown, Pin, PinOff, Trash2 } from "lucide-react";
import { ActionForm, Field } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Time24 } from "@/components/datetime24";
import { skipReasonLabel } from "@/lib/labels";
import { phaseAccent } from "@/lib/phase";
import { stepIcon, type StepStatus } from "@/lib/step-visual";
import { isDrive, type ComputedStep } from "@/lib/timeline";
import { formatDuration, formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { WeatherChip } from "@/components/weather";
import type { WeatherSlot } from "@/lib/weather-core";
import { deleteStep, unpinStep, updateStep } from "../actions";

/** Edit form of one step (opens under the card / travel arrow). */
function StepEditForm({ step }: { step: ComputedStep }) {
  const skipped = step.skipReason !== null;
  const shown = step.start ? formatTime(step.start) : "";
  const isShow = step.kind === "show";
  return (
    <div className="flex flex-col gap-3 px-3 py-3">
      <ActionForm action={updateStep}>
        <input type="hidden" name="id" value={step.id} />
        <input type="hidden" name="shownTime" value={shown} />
        <input type="hidden" name="computedStart" value={step.start?.toISOString() ?? ""} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field
            label={isDrive(step.kind) ? "Indulás" : "Kezdés"}
            htmlFor={`time-${step.id}`}
            hint={isShow ? "Az esemény adatainál módosítható." : "Átírva rögzül."}
          >
            <Time24 id={`time-${step.id}`} name="time" defaultValue={shown} disabled={isShow || skipped} />
          </Field>
          <Field label={isDrive(step.kind) ? "Becsült menetidő (ha nincs számolt)" : "Időtartam (perc)"} htmlFor={`dur-${step.id}`}>
            <Input id={`dur-${step.id}`} name="durationMin" type="number" min={0} defaultValue={step.durationMin} />
          </Field>
          {isDrive(step.kind) && (
            <Field label="Ráhagyás (perc)" htmlFor={`buf-${step.id}`}>
              <Input id={`buf-${step.id}`} name="bufferMin" type="number" min={0} defaultValue={step.bufferMin} />
            </Field>
          )}
        </div>
        <Field label="Név" htmlFor={`label-${step.id}`}>
          <Input id={`label-${step.id}`} name="label" defaultValue={step.label} />
        </Field>
        {!isShow && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="skipped" defaultChecked={step.skipped} className="size-4" />
            Kihagyás ezen a napon
          </label>
        )}
      </ActionForm>
      <div className="flex gap-2">
        {step.pinnedAt && (
          <form action={unpinStep}>
            <input type="hidden" name="id" value={step.id} />
            <Button type="submit" variant="outline">
              <PinOff /> Rögzítés feloldása
            </Button>
          </form>
        )}
        {!isShow && (
          <form action={deleteStep}>
            <input type="hidden" name="id" value={step.id} />
            <Button type="submit" variant="ghost" className="text-destructive">
              <Trash2 /> Lépés törlése
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

/** Time column shared by cards and travel arrows, so times line up. */
const TIME_COL = "w-14 shrink-0 text-right";

/** An activity at one place: a card with icon, start–end and duration. */
export function StepCard({ step, status, weather }: { step: ComputedStep; status: StepStatus | null; weather?: WeatherSlot }) {
  const skipped = step.skipReason !== null;
  const isShow = step.kind === "show";
  const a = phaseAccent(step.kind);
  const Icon = stepIcon[step.kind];
  return (
    <li data-step={step.kind} data-label={step.label} data-time={step.start ? formatTime(step.start) : "–"} data-status={status ?? undefined}>
      <details
        className={cn(
          "group relative overflow-hidden rounded-xl border bg-card shadow-xs open:bg-muted/30",
          isShow && !skipped && cn(a.border, a.soft),
          status === "now" && "ring-2 ring-primary",
          status === "past" && "opacity-60",
          skipped && "border-dashed bg-transparent shadow-none",
        )}
      >
        {!skipped && <span className={cn("absolute inset-y-0 left-0 w-1", a.dot)} aria-hidden />}
        <summary className={cn("flex min-h-16 cursor-pointer list-none items-center gap-3 py-3 pr-3 pl-4", skipped && "text-muted-foreground")}>
          <span className={cn(TIME_COL, "flex flex-col leading-tight")}>
            <span className={cn("font-mono text-base font-semibold tabular-nums", skipped && "line-through", isShow && !skipped && a.text)}>
              {step.start ? formatTime(step.start) : "–"}
            </span>
            {step.end && !skipped && step.effectiveMin > 0 && (
              <span className="font-mono text-xs text-muted-foreground tabular-nums">–{formatTime(step.end)}</span>
            )}
          </span>
          <span
            className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", skipped ? "bg-muted text-muted-foreground" : cn(a.soft, a.text, "border", a.border))}
            aria-hidden
          >
            <Icon className="size-5" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col leading-snug">
            <span className={cn("flex items-center gap-1.5 text-base", isShow && "font-semibold", skipped && "line-through")}>
              {step.label}
              {step.pinnedAt && !skipped && <Pin className="size-3.5 shrink-0 text-orange-600 dark:text-orange-400" aria-label="Kézzel rögzítve" />}
            </span>
            <span className="text-sm text-muted-foreground">
              {skipped ? skipReasonLabel[step.skipReason!] : step.effectiveMin > 0 ? formatDuration(step.effectiveMin) : ""}
              {status === "now" && <span className="ml-1.5 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">Most</span>}
            </span>
          </span>
          {weather && !skipped && <WeatherChip slot={weather} size="lg" />}
          <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="border-t">
          <StepEditForm step={step} />
        </div>
      </details>
    </li>
  );
}

/** Travel between two places: an arrow with a car, the departure time and where it goes. */
export function DriveConnector({
  step,
  from,
  to,
  status,
}: {
  step: ComputedStep;
  from: string;
  to: string;
  status: StepStatus | null;
}) {
  const skipped = step.skipReason !== null;
  return (
    <li data-step={step.kind} data-label={step.label} data-time={step.start ? formatTime(step.start) : "–"} data-status={status ?? undefined}>
      <details className="group">
        <summary
          className={cn("flex cursor-pointer list-none items-stretch gap-3 rounded-xl pr-3 pl-4 hover:bg-muted/40", status === "past" && "opacity-60")}
          aria-label={skipped ? `${step.label}: kihagyva` : `${step.label}: indulás ${step.start ? formatTime(step.start) : "?"}, ${from} → ${to}`}
        >
          <span className={cn(TIME_COL, "flex flex-col justify-center leading-tight")}>
            {skipped ? (
              <span className="text-muted-foreground">–</span>
            ) : (
              <>
                <span className="font-mono font-semibold text-sky-800 tabular-nums dark:text-sky-300">{step.start ? formatTime(step.start) : "?"}</span>
                <span className="text-xs text-muted-foreground">indulás</span>
              </>
            )}
          </span>
          <span className="flex w-10 shrink-0 flex-col items-center" aria-hidden>
            <span className={cn("w-0.5 flex-1", skipped ? "border-l-2 border-dashed border-muted-foreground/30" : "bg-sky-400 dark:bg-sky-600")} />
            <span
              className={cn(
                "my-0.5 flex size-9 items-center justify-center rounded-full",
                skipped ? "border border-dashed text-muted-foreground" : "bg-sky-600 text-white shadow-sm",
                status === "now" && "ring-2 ring-primary ring-offset-2 ring-offset-background",
              )}
            >
              <Car className="size-4" />
            </span>
            <span className={cn("w-0.5 flex-1", skipped ? "border-l-2 border-dashed border-muted-foreground/30" : "bg-sky-400 dark:bg-sky-600")} />
            <ArrowDown className={cn("-mt-1.5 size-4", skipped ? "text-muted-foreground/40" : "text-sky-500")} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col justify-center py-3 text-sm">
            {skipped ? (
              <span className="text-muted-foreground">
                {step.label} – {skipReasonLabel[step.skipReason!]}
              </span>
            ) : (
              <>
                <span>
                  <span className="font-medium">→ {to}</span>
                  {step.end && <span className="text-muted-foreground"> · érkezés {formatTime(step.end)}</span>}
                  {status === "now" && <span className="ml-1.5 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">Úton</span>}
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatDuration(step.effectiveMin)} · {step.driveComputed ? "Google szerint" : "becslés:"} {step.baseMin} p
                  {step.bufferMin > 0 && ` + ${step.bufferMin} p ráhagyás`}
                  {step.pinnedAt && " · rögzített indulás"}
                </span>
              </>
            )}
          </span>
          <ChevronDown className="size-4 shrink-0 self-center text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="mb-1 ml-[7.5rem] rounded-xl border bg-muted/30">
          <StepEditForm step={step} />
        </div>
      </details>
    </li>
  );
}
