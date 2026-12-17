import { Fragment, type ReactNode } from "react";
import { AlertTriangle, Coffee, MapPin } from "lucide-react";
import { stepStatus } from "@/lib/step-visual";
import type { ComputedStep, TimelineWarning } from "@/lib/timeline";
import type { WeatherSlot } from "@/lib/weather-core";
import type { LeftBehind } from "./step-row";
import { formatDayLong, formatDuration, formatTime, sameLocalDay } from "@/lib/time";
import { cn } from "@/lib/utils";
import { DriveConnector, NODE_COL, StepCard, TIME_COL } from "./step-row";

/** x of the spine: time column (3.5rem) + gap (0.75rem) + half the node column (1.25rem). */
/** The line runs through the circles: after the time column on bigger screens, at the left edge on phones. */
const SPINE_LEFT = "left-[1.25rem] sm:left-[5.5rem]";

/** A place on the way, like a station in a transit app: a ring on the spine and the place name. */
function Station({ name }: { name: string }) {
  return (
    <li className="flex items-center gap-3 py-1.5">
      <span className={TIME_COL} />
      <span className={NODE_COL} aria-hidden>
        <span className="size-4 rounded-full border-[3px] border-foreground/70 bg-background" />
      </span>
      <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold tracking-wide uppercase">
        <MapPin className="size-4 shrink-0 text-muted-foreground" aria-hidden /> {name}
      </span>
    </li>
  );
}

/** A thin row between cards: free time or a clash. */
function Between({ tone, icon: Icon, children, testId }: { tone: "muted" | "red"; icon: typeof Coffee; children: React.ReactNode; testId: string }) {
  return (
    <li className="flex items-center gap-3 py-0.5 text-xs" data-testid={testId}>
      <span className={TIME_COL} />
      <span className={NODE_COL} aria-hidden>
        <span className={cn("flex size-6 items-center justify-center rounded-full bg-background", tone === "red" ? "text-red-700 dark:text-red-400" : "text-muted-foreground")}>
          <Icon className="size-3.5" />
        </span>
      </span>
      <span className={cn("min-w-0 flex-1 rounded-md px-2 py-1", tone === "red" ? "bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300" : "text-muted-foreground")}>
        {children}
      </span>
    </li>
  );
}

/** The current time across the spine (calendar-style red line). */
function NowLine({ now }: { now: Date }) {
  return (
    <li className="flex items-center gap-3 py-1" data-testid="now-line" aria-label={`Most: ${formatTime(now)}`}>
      <span className={cn(TIME_COL, "font-mono text-xs font-semibold text-red-600 tabular-nums dark:text-red-400")}>{formatTime(now)}</span>
      <span className={NODE_COL} aria-hidden>
        <span className="size-3 rounded-full bg-red-600 ring-4 ring-background dark:bg-red-500" />
      </span>
      <span className="h-0.5 flex-1 rounded-full bg-red-600 dark:bg-red-500" aria-hidden />
    </li>
  );
}

/**
 * The day as a run sheet on one continuous spine (like a transit journey): activity cards hang off
 * nodes, travel is a thick blue leg with a car, places are stations, free time and clashes sit in
 * between, and a red line marks the current time.
 */
export function TimelineView({
  steps,
  warnings,
  startPlace,
  venueName,
  now,
  weather,
  moves,
}: {
  steps: ComputedStep[];
  warnings: TimelineWarning[];
  /** where the day starts ("Próbaterem", a previous venue, a hotel) */
  startPlace: string;
  venueName: string;
  now: Date;
  /** forecast per step id */
  weather?: Map<string, WeatherSlot> | null;
  /** move step id → its car board and a one-line summary */
  moves?: Map<string, { board: ReactNode; summary: string | null; left?: LeftBehind; leftLabel?: string }>;
}) {
  const after = new Map(warnings.flatMap((w) => (w.type === "no_show" ? [] : [[w.stepId, w] as const])));
  const timed = steps.filter((s) => s.start && s.skipReason === null);
  const dayStart = timed[0]?.start ?? null;
  const dayEnd = timed.at(-1)?.end ?? null;
  const anyNow = steps.some((s) => stepStatus(s, now) === "now");
  // The red line goes before the first step still to come, while the day is under way and no step is running.
  const nowBefore =
    !anyNow && dayStart && dayEnd && now > dayStart && now < dayEnd ? (timed.find((s) => s.start! > now)?.id ?? null) : null;

  // Walk the day once: where we are before each travel step, and where the date changes.
  const items: { step: ComputedStep; from: string; to: string | null; dayHeader: Date | null }[] = [];
  // A day that starts by everyone travelling from home starts at "Otthonok", not at the practice room.
  const firstActive = steps.find((s) => s.skipReason === null);
  const startStation = firstActive?.moveType === "gather" ? "Otthonok" : startPlace;
  let place = startStation;
  let lastDay: Date | null = null;
  for (const s of steps) {
    const dayHeader = s.start && lastDay && !sameLocalDay(lastDay, s.start) ? s.start : null;
    if (s.start) lastDay = s.start;
    const from = place;
    const to = s.moveType
      ? s.moveTo === "homes"
        ? "Otthonok"
        : s.moveTo === "venue"
          ? venueName
          : s.moveTo === "practice_room"
            ? "Próbaterem"
            : (s.placeAddress ?? "Egyéb hely")
      : null;
    if (to && s.skipReason === null) place = to;
    items.push({ step: s, from, to, dayHeader });
  }
  return (
    <div className="relative">
      <span className={cn("absolute top-4 bottom-4 w-[3px] -translate-x-1/2 rounded-full bg-muted-foreground/35", SPINE_LEFT)} aria-hidden />
      <ol className="relative flex flex-col" data-testid="timeline">
        <Station name={startStation} />
        {items.map(({ step: s, from, to, dayHeader }) => {
          const status = stepStatus(s, now);
          const w = after.get(s.id);
          return (
            <Fragment key={s.id}>
              {dayHeader && (
                <li className="flex gap-3 pt-3 pb-1">
                  <span className={TIME_COL} />
                  <span className={NODE_COL} />
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium capitalize">{formatDayLong(dayHeader)}</span>
                </li>
              )}
              {nowBefore === s.id && <NowLine now={now} />}
              {to ? (
                <>
                  <DriveConnector step={s} from={from} to={to} status={status} board={moves?.get(s.id)?.board} left={moves?.get(s.id)?.left} leftLabel={moves?.get(s.id)?.leftLabel} />
                  {s.skipReason === null && <Station name={to} />}
                </>
              ) : (
                <StepCard step={s} status={status} weather={weather?.get(s.id)} board={moves?.get(s.id)?.board} summary={moves?.get(s.id)?.summary} />
              )}
              {w?.type === "gap" && (
                <Between tone="muted" icon={Coffee} testId="gap">
                  {formatDuration(w.minutes)} szabad
                </Between>
              )}
              {w?.type === "overlap" && (
                <Between tone="red" icon={AlertTriangle} testId="overlap">
                  {formatDuration(w.minutes)} ütközés: a következő lépés előbb kezdődik, mint hogy ez véget érne
                </Between>
              )}
            </Fragment>
          );
        })}
      </ol>
    </div>
  );
}
