import { createElement, type ReactNode } from "react";
import { ChevronDown, Pin, PinOff, Trash2 } from "lucide-react";
import { ActionForm, Field, NativeSelect } from "@/components/form";
import { AddressInput } from "@/components/address-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Time24 } from "@/components/datetime24";
import { hasGoogleKey } from "@/lib/google";
import { moveCargoLabel, moveCargos, movePlaceLabel, movePlaces, skipReasonLabel } from "@/lib/labels";
import { stepAccent } from "@/lib/phase";
import { iconOf, type StepStatus } from "@/lib/step-visual";
import { stepLabel, type ComputedStep } from "@/lib/timeline";
import { formatDuration, formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { WeatherChip } from "@/components/weather";
import type { WeatherSlot } from "@/lib/weather-core";
import { deleteStep, unpinStep, updateStep } from "../actions";

/** Edit form of one step (opens under the card / travel leg). */
function StepEditForm({ step }: { step: ComputedStep }) {
  const skipped = step.skipReason !== null;
  const shown = step.start ? formatTime(step.start) : "";
  const isShow = step.kind === "show";
  const band = step.moveType === "band";
  const move = step.kind === "move";
  // Getting there / going home: always people-only and timed from the settings, so only the time and "skip" are editable.
  const homes = move && !band;
  const usesCustom = move && (step.moveFrom === "custom" || step.moveTo === "custom");
  return (
    <div className="flex flex-col gap-3 px-3 py-3">
      <ActionForm action={updateStep}>
        <input type="hidden" name="id" value={step.id} />
        <input type="hidden" name="shownTime" value={shown} />
        <input type="hidden" name="computedStart" value={step.start?.toISOString() ?? ""} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label={move ? "Indulás" : "Kezdés"} htmlFor={`time-${step.id}`} hint={isShow ? "Az esemény adatainál módosítható." : "Átírva rögzül."}>
            <Time24 id={`time-${step.id}`} name="time" defaultValue={shown} disabled={isShow || skipped} />
          </Field>
          {homes ? (
            <input type="hidden" name="durationMin" value={step.durationMin} />
          ) : (
            <Field label={band ? "Becsült menetidő (ha nincs számolt)" : "Időtartam (perc)"} htmlFor={`dur-${step.id}`}>
              <Input id={`dur-${step.id}`} name="durationMin" type="number" min={0} defaultValue={step.durationMin} />
            </Field>
          )}
        </div>
        {homes ? (
          <input type="hidden" name="label" value={step.label} />
        ) : (
          <Field label="Név" htmlFor={`label-${step.id}`}>
            <Input id={`label-${step.id}`} name="label" defaultValue={step.label} />
          </Field>
        )}
        {move && !homes && (
          <div className="grid grid-cols-3 gap-3">
            <Field label="Honnan" htmlFor={`from-${step.id}`}>
              <NativeSelect id={`from-${step.id}`} name="moveFrom" defaultValue={step.moveFrom ?? "practice_room"}>
                {movePlaces.map((p) => (
                  <option key={p} value={p}>{movePlaceLabel[p]}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Hova" htmlFor={`to-${step.id}`}>
              <NativeSelect id={`to-${step.id}`} name="moveTo" defaultValue={step.moveTo ?? "venue"}>
                {movePlaces.map((p) => (
                  <option key={p} value={p}>{movePlaceLabel[p]}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Mit visz" htmlFor={`cargo-${step.id}`}>
              <NativeSelect id={`cargo-${step.id}`} name="cargo" defaultValue={step.cargo ?? "both"}>
                {moveCargos.map((c) => (
                  <option key={c} value={c}>{moveCargoLabel[c]}</option>
                ))}
              </NativeSelect>
            </Field>
          </div>
        )}
        {usesCustom && (
          <Field label="Egyéb hely címe" htmlFor={`place-${step.id}`}>
            <AddressInput
              id={`place-${step.id}`}
              prefix="place"
              defaultAddress={step.placeAddress}
              defaultLat={step.placeLat}
              defaultLng={step.placeLng}
              googleEnabled={hasGoogleKey()}
              placeholder="pl. szállás"
            />
          </Field>
        )}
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

/** The step's settings, folded away below its board. */
function StepSettings({ step }: { step: ComputedStep }) {
  return (
    <details className="border-t">
      <summary className="cursor-pointer list-none px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">Lépés beállításai</summary>
      {/* Keyed on the saved values: the form's inputs are uncontrolled, so without this they keep
          showing what was there before a save (e.g. an old departure time) and a second save would
          write it back. */}
      <StepEditForm
        key={[step.start?.getTime(), step.pinnedAt?.getTime(), step.label, step.durationMin, step.skipped, step.moveFrom, step.moveTo, step.cargo, step.placeAddress].join("|")}
        step={step}
      />
    </details>
  );
}

/**
 * Run-sheet rows share three columns: time | node on the spine | content. The spine itself is
 * drawn once by TimelineView behind the node column (see SPINE_LEFT there).
 */
export const TIME_COL = "w-14 shrink-0 text-right";
export const NODE_COL = "relative flex w-10 shrink-0 justify-center";

/**
 * An activity at one place, or getting there / going home: a node on the spine and a card with
 * name, duration and weather. Moves carry their car board in the opened card.
 */
export function StepCard({
  step,
  status,
  weather,
  board,
  summary,
}: {
  step: ComputedStep;
  status: StepStatus | null;
  weather?: WeatherSlot;
  board?: ReactNode;
  /** moves: who goes how, in one line */
  summary?: string | null;
}) {
  const skipped = step.skipReason !== null;
  const isShow = step.kind === "show";
  const a = stepAccent(step);
  const label = stepLabel(step);
  return (
    <li
      data-step={step.kind}
      data-move={step.moveType ?? undefined}
      data-label={label}
      data-time={step.start ? formatTime(step.start) : "–"}
      data-status={status ?? undefined}
      className={cn("flex gap-3 py-1", status === "past" && "opacity-60")}
    >
      <span className={cn(TIME_COL, "flex flex-col pt-3 leading-tight")}>
        <span className={cn("font-mono text-base font-semibold tabular-nums", skipped && "text-muted-foreground line-through", isShow && !skipped && a.text)}>
          {step.start ? formatTime(step.start) : "–"}
        </span>
        {step.end && !skipped && step.effectiveMin > 0 && (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">–{formatTime(step.end)}</span>
        )}
      </span>
      <span className={cn(NODE_COL, "pt-2")} aria-hidden>
        <span className="rounded-full bg-background">
          <span
            className={cn(
              "flex size-10 items-center justify-center rounded-full border-2",
              skipped ? "border-dashed bg-muted text-muted-foreground" : cn(a.soft, a.text, a.border),
              status === "now" && "ring-2 ring-primary ring-offset-2 ring-offset-background",
            )}
          >
            {createElement(iconOf(step), { className: "size-5" })}
          </span>
        </span>
      </span>
      <details
        className={cn(
          "group min-w-0 flex-1 overflow-hidden rounded-xl border bg-card shadow-xs open:bg-muted/30",
          isShow && !skipped && cn(a.border, a.soft, "border-2"),
          step.kind === "move" && !skipped && cn("border-l-4", a.border),
          status === "now" && "border-primary ring-1 ring-primary",
          skipped && "border-dashed bg-transparent shadow-none",
        )}
      >
        <summary className={cn("flex min-h-16 cursor-pointer list-none items-center gap-3 px-3 py-2.5", skipped && "text-muted-foreground")}>
          <span className="flex min-w-0 flex-1 flex-col leading-snug">
            <span className={cn("flex items-center gap-1.5 text-base", isShow && "font-semibold", skipped && "line-through")}>
              {label}
              {step.pinnedAt && !skipped && <Pin className="size-3.5 shrink-0 text-orange-600 dark:text-orange-400" aria-label="Kézzel rögzítve" />}
            </span>
            <span className="text-sm text-muted-foreground">
              {skipped ? skipReasonLabel[step.skipReason!] : step.effectiveMin > 0 ? formatDuration(step.effectiveMin) : ""}
              {status === "now" && <span className="ml-1.5 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">Most</span>}
            </span>
            {summary && !skipped && <span className="text-xs text-muted-foreground" data-testid="move-summary">{summary}</span>}
          </span>
          {weather && !skipped && <WeatherChip slot={weather} size="lg" />}
          <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        {board && !skipped && <div className="border-t p-3">{board}</div>}
        <StepSettings step={step} />
      </details>
    </li>
  );
}

/** The band travelling between two places: a thick blue leg on the spine with a car (transit-app style). */
export function DriveConnector({
  step,
  from,
  to,
  status,
  board,
  summary,
  weather,
}: {
  step: ComputedStep;
  from: string;
  to: string;
  status: StepStatus | null;
  weather?: WeatherSlot;
  board?: ReactNode;
  summary?: string | null;
}) {
  const skipped = step.skipReason !== null;
  // Trips from or to the homes: everyone travels on their own schedule, the step is the meeting
  // (or leaving) window at the shared end of the trip.
  const personal = step.moveType === "gather" || step.moveType === "disperse";
  return (
    <li
      data-step={step.kind}
      data-move={step.moveType ?? undefined}
      data-label={step.label}
      data-time={step.start ? formatTime(step.start) : "–"}
      data-status={status ?? undefined}
      className={cn("flex gap-3", status === "past" && "opacity-60")}
    >
      <span className={cn(TIME_COL, "flex flex-col justify-center py-4 leading-tight")}>
        {skipped ? (
          <span className="text-muted-foreground">–</span>
        ) : (
          <>
            <span className="font-mono text-base font-semibold text-sky-800 tabular-nums dark:text-sky-300">{step.start ? formatTime(step.start) : "?"}</span>
            <span className="text-xs text-muted-foreground">{step.moveType === "gather" ? "gyülekező" : "indulás"}</span>
          </>
        )}
      </span>
      <span className={cn(NODE_COL, "items-center")} aria-hidden>
        <span
          className={cn(
            "absolute inset-y-0 left-1/2 w-1.5 -translate-x-1/2 rounded-full",
            skipped ? "border-l-2 border-dashed border-muted-foreground/40 bg-background" : "bg-sky-500 dark:bg-sky-600",
          )}
        />
        <span
          className={cn(
            "relative flex size-9 items-center justify-center rounded-full ring-4 ring-background",
            skipped ? "border border-dashed bg-background text-muted-foreground" : "bg-sky-600 text-white shadow-sm",
            status === "now" && "ring-primary",
          )}
        >
          {createElement(iconOf(step), { className: "size-4" })}
        </span>
      </span>
      <details className="group min-w-0 flex-1 self-center">
        <summary
          className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-2 py-3 hover:bg-muted/40"
          aria-label={skipped ? `${step.label}: kihagyva` : `${step.label}: indulás ${step.start ? formatTime(step.start) : "?"}, ${from} → ${to}`}
        >
          <span className="flex min-w-0 flex-1 flex-col text-sm">
            {skipped ? (
              <span className="text-muted-foreground">
                {step.label} – {skipReasonLabel[step.skipReason!]}
              </span>
            ) : (
              <>
                <span className="text-base">
                  <span className="font-medium">{personal ? `${step.label} → ${to}` : `→ ${to}`}</span>
                  {step.end && !personal && <span className="text-muted-foreground"> · érkezés {formatTime(step.end)}</span>}
                  {status === "now" && <span className="ml-1.5 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">Úton</span>}
                </span>
                {personal ? (
                  <span className="text-xs text-muted-foreground">
                    {step.moveType === "gather"
                      ? `mindenki otthonról indul, a saját idejében · ${formatDuration(step.effectiveMin)} gyülekező`
                      : "mindenki hazaindul, a saját idejében"}
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    <span className="font-medium text-sky-800 dark:text-sky-300">{formatDuration(step.effectiveMin)}</span> ·{" "}
                    {step.driveComputed ? "Google szerint" : "becslés:"} {step.baseMin} p
                    {step.bufferUsed > 0 && ` + ${step.bufferUsed} p ráhagyás`}
                    {step.pinnedAt && " · rögzített indulás"}
                  </span>
                )}
                {summary && <span className="text-xs text-muted-foreground" data-testid="move-summary">{summary}</span>}
              </>
            )}
          </span>
          {weather && !skipped && <WeatherChip slot={weather} size="lg" />}
          <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="mb-1 overflow-hidden rounded-xl border bg-muted/30">
          {board && !skipped && <div className="p-3">{board}</div>}
          <StepSettings step={step} />
        </div>
      </details>
    </li>
  );
}
