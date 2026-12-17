import Link from "next/link";
import { Fragment } from "react";
import { ArrowRight, Car, ChevronDown, House, MapPin, Package, UserRound, type LucideIcon } from "lucide-react";
import { ACCENTS, type AccentKey } from "@/lib/colors";
import { stepAccent } from "@/lib/phase";
import { iconOf, stepStatus } from "@/lib/step-visual";
import { stepLabel, type ComputedStep } from "@/lib/timeline";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { WeatherChip } from "@/components/weather";
import type { WeatherSlot } from "@/lib/weather-core";

const TIME = "w-12 shrink-0 text-right font-mono tabular-nums";
const NODE = "relative flex w-8 shrink-0 justify-center";

/** A personal step of one member (leaving home, a pickup, a drop-off, getting home). */
export type PersonalRow = {
  key: string;
  at: Date | null;
  kind: "leave" | "pickup" | "dropoff" | "home";
  label: string;
  sub?: string | null;
  /** map link for an address */
  href?: string | null;
  /** e.g. gear to bring from home */
  remind?: string | null;
};

/** My car on one of the band's trips, shown when the trip row is opened. */
export type TripDetail = {
  carName: string;
  color: AccentKey;
  driving: boolean;
  driverName: string | null;
  people: { name: string; note: string | null }[];
  gear: string[];
  /** I change into this car from another one */
  fromCar: string | null;
};

const ROW_ICON: Record<PersonalRow["kind"], LucideIcon> = { leave: House, pickup: UserRound, dropoff: UserRound, home: House };

function Personal({ row }: { row: PersonalRow }) {
  const Icon = ROW_ICON[row.kind];
  return (
    <li className="flex items-center gap-2 py-0.5" data-personal={row.kind}>
      <span className={cn(TIME, "font-semibold text-indigo-800 dark:text-indigo-300")}>{row.at ? formatTime(row.at) : "?"}</span>
      <span className={NODE} aria-hidden>
        <span className="flex size-6 items-center justify-center rounded-full border border-dashed border-indigo-400 bg-background text-indigo-700 dark:border-indigo-600 dark:text-indigo-300">
          <Icon className="size-3.5" />
        </span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col rounded-lg border border-dashed border-indigo-300 px-3 py-1.5 leading-snug dark:border-indigo-800">
        <span className="font-medium">{row.label}</span>
        {row.sub &&
          (row.href ? (
            <Link href={row.href} target="_blank" className="flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:underline">
              <MapPin className="size-3 shrink-0" /> {row.sub}
            </Link>
          ) : (
            <span className="text-xs text-muted-foreground">{row.sub}</span>
          ))}
        {row.remind && (
          <span className="mt-1 flex items-start gap-1 rounded-md bg-amber-950/50 px-2 py-1 text-xs font-medium text-amber-200" data-testid="remind">
            <Package className="mt-px size-3.5 shrink-0" /> {row.remind}
          </span>
        )}
      </span>
    </li>
  );
}

/**
 * Short run sheet for Napom, on the same spine as the event page: cards, blue legs for the band's
 * trips, and the member's own steps (dashed) before getting there and after going home.
 */
export function TimelineCompact({
  steps,
  venueName,
  now,
  weather,
  personal,
  trips,
  placeOf,
}: {
  steps: ComputedStep[];
  venueName: string;
  now: Date;
  weather?: Map<string, WeatherSlot> | null;
  personal?: { before: PersonalRow[]; after: PersonalRow[]; beforeStepId: string | null; afterStepId: string | null };
  trips?: Map<string, TripDetail>;
  /** a band trip's destination: name and map link */
  placeOf?: (s: ComputedStep) => TripPlace;
}) {
  const active = steps.filter((s) => s.start && s.skipReason === null);
  const beforeId = personal?.beforeStepId ?? active[0]?.id;
  const afterId = personal?.afterStepId ?? active.at(-1)?.id;
  return (
    <div className="relative">
      {/* spine: time (3rem) + gap (0.5rem) + half node (1rem) */}
      <span className="absolute top-4 bottom-4 left-[4.5rem] w-0.5 -translate-x-1/2 bg-border" aria-hidden />
      <ol className="relative flex flex-col text-sm" data-testid="timeline-compact">
        {active.map((s) => {
          const status = stepStatus(s, now);
          const before = s.id === beforeId ? personal?.before.map((r) => <Personal key={r.key} row={r} />) : null;
          const after = s.id === afterId ? personal?.after.map((r) => <Personal key={r.key} row={r} />) : null;
          if (s.moveType === "band") {
            const to: TripPlace = placeOf?.(s) ?? {
              name: s.moveTo === "venue" ? venueName : s.moveTo === "practice_room" ? "Próbaterem" : (s.placeAddress ?? "Egyéb hely"),
              address: null,
              href: null,
            };
            return (
              <Fragment key={s.id}>
                {before}
                <li className={cn(status === "past" && "opacity-50")} data-step="move" data-move="band">
                  <Trip step={s} to={to} status={status} detail={trips?.get(s.id)} />
                </li>
                {after}
              </Fragment>
            );
          }
          const a = stepAccent(s);
          const Icon = iconOf(s);
          const show = s.kind === "show";
          return (
            <Fragment key={s.id}>
              {before}
              <li className={cn("flex items-center gap-2 py-1", status === "past" && "opacity-50")} data-step={s.kind} data-move={s.moveType ?? undefined}>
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
                    s.kind === "move" && cn("border-l-4", a.border),
                    status === "now" && "border-primary",
                  )}
                >
                  <span className="flex min-w-0 flex-1 flex-col items-start text-base leading-snug">
                    {stepLabel(s)}
                    {status === "now" && <span className="rounded-full bg-primary px-2 text-xs font-medium text-primary-foreground">most</span>}
                  </span>
                  {/* No weather on travel rows: the cards around them carry it. */}
                  {s.kind !== "move" && weather?.get(s.id) && <WeatherChip slot={weather.get(s.id)!} className="font-normal" />}
                </span>
              </li>
              {after}
            </Fragment>
          );
        })}
      </ol>
    </div>
  );
}

export type TripPlace = { name: string; address: string | null; href: string | null };

/** A band trip: the time, an arrow to the place (with its map link), whose car I'm in. */
function Trip({ step, to, status, detail }: { step: ComputedStep; to: TripPlace; status: ReturnType<typeof stepStatus>; detail?: TripDetail }) {
  const row = (
    <span className="flex items-center gap-2">
      <span className={cn(TIME, "py-3 font-semibold text-sky-300")}>{formatTime(step.start!)}</span>
      <span className={cn(NODE, "self-stretch items-center")} aria-hidden>
        <span className="absolute inset-y-0 left-1/2 w-1.5 -translate-x-1/2 rounded-full bg-sky-600" />
        <span className="relative flex size-7 items-center justify-center rounded-full bg-sky-600 text-white ring-4 ring-background">
          <Car className="size-3.5" />
        </span>
      </span>
      <span className="min-w-0 flex-1 text-sky-200">
        <span className="flex items-center gap-1.5">
          <ArrowRight className="size-4 shrink-0" aria-label="ide:" />
          <span className="min-w-0 truncate font-medium">{to.name}</span>
          {status === "now" && <span className="rounded-full bg-primary px-2 text-xs text-primary-foreground">úton</span>}
        </span>
        {/* A link inside the summary opens the map only (it doesn't fold the card). */}
        {to.href && (
          <a
            href={to.href}
            target="_blank"
            rel="noopener noreferrer"
            className="flex w-fit max-w-full items-center gap-1 py-0.5 text-xs text-muted-foreground underline-offset-2 hover:underline"
            aria-label={`${to.name} a Google Térképen (új lapon)`}
            data-testid="trip-map"
          >
            <MapPin className="size-3 shrink-0" aria-hidden /> <span className="truncate">{to.address ?? "Térkép"}</span>
          </a>
        )}
        {detail && <span className="block text-xs text-muted-foreground">{detail.driving ? "te vezetsz" : `${detail.driverName ?? "?"} vezet`} · {detail.carName}</span>}
      </span>
      {detail && <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />}
    </span>
  );
  if (!detail) return row;
  const a = ACCENTS[detail.color];
  return (
    <details className="group" data-testid="trip">
      <summary className="cursor-pointer list-none">{row}</summary>
      <div className={cn("mb-2 ml-[5rem] flex flex-col gap-1.5 rounded-lg border-l-4 p-2.5 text-sm", a.border, a.soft)} data-testid="trip-detail">
        <span className="font-medium">
          <span className="font-mono">{detail.carName}</span>
          {detail.driving ? " · te vezetsz" : detail.driverName ? ` · ${detail.driverName} vezet` : ""}
        </span>
        {detail.fromCar && <span className="text-xs text-sky-300">Átszállsz ide: {detail.fromCar} autóból</span>}
        {detail.people.length > 0 ? (
          <ul className="flex flex-col gap-0.5">
            {detail.people.map((p) => (
              <li key={p.name} className="flex items-center gap-1.5">
                <UserRound className="size-3.5 shrink-0 text-muted-foreground" /> {p.name}
                {p.note && <span className="text-xs text-sky-300">· {p.note}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-xs text-muted-foreground">Nincs más utas.</span>
        )}
        {detail.gear.length > 0 && (
          <span className="flex items-start gap-1.5 text-muted-foreground">
            <Package className="mt-0.5 size-3.5 shrink-0 text-amber-400" /> {detail.gear.join(", ")}
          </span>
        )}
      </div>
    </details>
  );
}
