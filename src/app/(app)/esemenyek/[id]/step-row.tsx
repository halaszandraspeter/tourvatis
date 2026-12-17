import { createElement, type ReactNode } from "react";
import { AlertTriangle, Briefcase, ChevronDown, Package, Pin, User } from "lucide-react";
import { LiveTime } from "@/components/busy";
import { skipReasonLabel } from "@/lib/labels";
import { stepAccent } from "@/lib/phase";
import { iconOf, type StepStatus } from "@/lib/step-visual";

export type LeftBehind = { people: number; containers: number; items: number };
import { stepLabel, type ComputedStep } from "@/lib/timeline";
import { formatDuration, formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { WeatherChip } from "@/components/weather";
import type { WeatherSlot } from "@/lib/weather-core";

/**
 * Run-sheet rows share three columns: time | node on the spine | content. The spine itself is
 * drawn once by TimelineView behind the node column (see SPINE_LEFT there).
 */
/** Times sit left of the line on bigger screens; on phones they go under the circle instead. */
export const TIME_COL = "w-14 shrink-0 text-right max-sm:hidden";
export const NODE_COL = "relative flex w-10 shrink-0 justify-center";

/** Phones only: the start time under a timeline circle (the circle stays on the line). */
function TimeUnder({ step, className }: { step: ComputedStep; className?: string }) {
  if (!step.start || step.skipReason !== null) return null;
  return (
    // Hangs under the circle without taking space, so the circle stays centred on its card.
    <span
      className={cn(
        "absolute top-full left-1/2 mt-1 -translate-x-1/2 rounded bg-background px-0.5 font-mono text-[11px] leading-tight font-semibold whitespace-nowrap tabular-nums sm:hidden",
        className,
      )}
      data-testid="time-under"
    >
      {step.kind === "show" ? formatTime(step.start) : <LiveTime>{formatTime(step.start)}</LiveTime>}
    </span>
  );
}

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
  const openable = Boolean(board) && !skipped;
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
          {isShow ? (step.start ? formatTime(step.start) : "–") : <LiveTime>{step.start ? formatTime(step.start) : "–"}</LiveTime>}
        </span>
      </span>
      {/* Circle centred on the closed card (card min-height 4rem, row padding 0.25rem). */}
      <span className={cn(NODE_COL, "items-start pt-3")} aria-hidden>
        <span className="relative rounded-full bg-background">
          <span
            className={cn(
              "flex size-10 items-center justify-center rounded-full border-2",
              skipped ? "border-dashed bg-muted text-muted-foreground" : cn(a.soft, a.text, a.border),
              status === "now" && "ring-2 ring-primary ring-offset-2 ring-offset-background",
            )}
          >
            {createElement(iconOf(step), { className: "size-5" })}
          </span>
          <TimeUnder step={step} className={isShow ? a.text : undefined} />
        </span>
      </span>
      {(() => {
        const box = cn(
          "group min-w-0 flex-1 overflow-hidden rounded-xl border bg-card shadow-xs",
          openable && "open:bg-muted/30",
          isShow && !skipped && cn(a.border, a.soft, "border-2"),
          step.kind === "move" && !skipped && cn("border-l-4", a.border),
          status === "now" && "border-primary ring-1 ring-primary",
          skipped && "border-dashed bg-transparent shadow-none",
        );
        const head = (
          <>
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
          </>
        );
        const row = cn("flex min-h-16 items-center gap-3 px-3 py-2.5", skipped && "text-muted-foreground");
        // Only a card with something inside (a move's cars) opens; the rest is edited in edit mode.
        return openable ? (
          <details className={box}>
            <summary className={cn(row, "cursor-pointer list-none")}>
              {head}
              <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="border-t p-3">{board}</div>
          </details>
        ) : (
          <div className={box}>
            <div className={row}>{head}</div>
          </div>
        );
      })()}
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
  left,
  leftLabel = "Lemarad",
}: {
  step: ComputedStep;
  from: string;
  to: string;
  status: StepStatus | null;
  board?: ReactNode;
  /** how many people / containers / items are not in any car of this trip (or not set up yet) */
  left?: LeftBehind;
  leftLabel?: string;
}) {
  const skipped = step.skipReason !== null;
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
            <span className="font-mono text-base font-semibold text-sky-800 tabular-nums dark:text-sky-300"><LiveTime>{step.start ? formatTime(step.start) : "?"}</LiveTime></span>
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
          <TimeUnder step={step} className="text-sky-700 dark:text-sky-300" />
        </span>
      </span>
      {/* A see-through card with a dashed outline: a trip, not an activity, but not floating either. */}
      <details className="group my-1 min-w-0 flex-1 self-center rounded-xl border border-dashed border-sky-500/50" data-testid="travel-card">
        <summary
          className="flex min-h-14 cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2.5 hover:bg-sky-500/5"
          aria-label={skipped ? `${step.label}: kihagyva` : `${step.label}: indulás ${step.start ? formatTime(step.start) : "?"}, ${from} → ${to}`}
        >
          <span className="flex min-w-0 flex-1 flex-col text-sm">
            {skipped ? (
              <span className="text-muted-foreground">
                {step.label} – {skipReasonLabel[step.skipReason!]}
              </span>
            ) : (
              // Closed: just the step's name (the places are the pins on the line), plus a warning
              // when people or needed gear would stay behind.
              <>
                <span className="text-base">
                  <span className="font-medium">{step.label}</span>
                  {status === "now" && <span className="ml-1.5 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">Úton</span>}
                </span>
                {left && left.people + left.containers + left.items > 0 && (
                  // Only how many: the details are on the board when the card is opened.
                  <span className="flex items-center gap-1.5 text-sm font-medium text-amber-800 dark:text-amber-400" data-testid="left-behind">
                    <AlertTriangle className="size-4 shrink-0" aria-hidden />
                    <span className="lowercase">{leftLabel}:</span>
                    {(
                      [
                        [left.people, User, "ember"],
                        [left.containers, Briefcase, "csomag"],
                        [left.items, Package, "tárgy"],
                      ] as const
                    )
                      .filter(([n]) => n > 0)
                      .map(([n, Icon, what]) => (
                        <span key={what} className="inline-flex items-center gap-0.5 tabular-nums" title={`${n} ${what}`} aria-label={`${n} ${what}`}>
                          <Icon className="size-4" aria-hidden />
                          {n}
                        </span>
                      ))}
                  </span>
                )}
              </>
            )}
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        {/* Its time follows the steps around it, so there is nothing to set here: all the room
            goes to the cars. */}
        {board && !skipped && <div className="px-2 pb-2">{board}</div>}
      </details>
    </li>
  );
}
