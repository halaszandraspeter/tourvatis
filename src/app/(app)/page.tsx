import Link from "next/link";
import { DateTile } from "@/components/date-tile";
import { SectionTitle } from "@/components/section-title";
import { AlertTriangle, CalendarDays, CheckCircle2, Circle, ListChecks } from "lucide-react";
import { and, asc, count, eq, gte, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { PageHeader } from "@/components/page-header";
import { Suspense } from "react";
import { WeatherSummary, WithWeather } from "@/components/weather";
import { weatherPlaces, type TimelineWeather } from "@/lib/weather";
import { ParkingInfo } from "@/components/parking";
import { VenueActions } from "@/components/venue-actions";
import { visitGreeting } from "@/lib/greetings";
import type { ComputedStep } from "@/lib/timeline";
import { mapsLink } from "@/lib/google";
import { getSettings } from "@/lib/settings";
import { requireMe } from "@/lib/session";
import { loadEvent, upcomingCutoff, type Attendee, type Board } from "@/lib/events";
import { formatDayLong, formatDayShort, now } from "@/lib/time";
import { TimelineCompact, type PersonalRow } from "@/components/timeline-compact";
import type { BoardSeat } from "@/lib/events";

/** The car I'm in on a move, with my role and who else is in it. */
function myCar(board: Board | undefined, meId: string) {
  for (const c of board?.cars ?? []) {
    const driving = c.driver?.personId === meId;
    if (driving || c.passengers.some((p) => p.personId === meId)) {
      const others = [
        ...(c.driver && !driving ? [`${c.driver.name} (sofőr)`] : []),
        ...c.passengers.filter((p) => p.personId !== meId).map((p) => p.name),
      ];
      return { car: c, driving, others };
    }
  }
  return null;
}

const byTime = (a: BoardSeat, b: BoardSeat) => (a.at?.getTime() ?? Infinity) - (b.at?.getTime() ?? Infinity);

/** My own steps before getting there: leaving home, the pickups I make. */
function beforeRows(board: Board | undefined, me: Attendee, bring: string[]): PersonalRow[] {
  const remind = bring.length ? `Ne hagyd otthon: ${bring.join(", ")}` : null;
  const mine = myCar(board, me.person.id);
  if (mine?.driving) {
    return [
      {
        key: "leave",
        at: mine.car.schedule.start,
        kind: "leave",
        label: `Indulás otthonról · te vezetsz (${mine.car.name})`,
        sub: mine.others.length ? `veled: ${mine.others.join(", ")}` : null,
        remind,
      },
      ...mine.car.passengers
        .filter((p) => p.stop === "home")
        .sort(byTime)
        .map((p): PersonalRow => ({
          key: `pick-${p.personId}`,
          at: p.at,
          kind: "pickup",
          label: `Felveszed: ${p.name}`,
          sub: p.address ?? "nincs cím megadva",
          href: p.address ? mapsLink({ address: p.address }) : null,
        })),
    ];
  }
  if (mine) {
    const seat = mine.car.passengers.find((p) => p.personId === me.person.id)!;
    return [
      seat.stop === "home"
        ? { key: "leave", at: seat.at, kind: "pickup", label: `Légy kész: ${mine.car.driver?.name ?? "?"} felvesz`, sub: mine.car.name, remind }
        : { key: "leave", at: mine.car.schedule.start, kind: "leave", label: `Indulás ${mine.car.driver?.name ?? "?"} autójával`, sub: mine.car.name, remind },
    ];
  }
  if (me.gather?.kind === "self") {
    return [
      {
        key: "leave",
        at: me.leaveAt,
        kind: "leave",
        label: me.ep.thereStepId && me.thereTo ? `Indulás otthonról, saját úton → ${me.thereTo}` : "Indulás otthonról",
        sub: me.gatherNote ?? (me.gather.travelMin != null ? `${me.gather.travelMin} perc saját úton` : null),
        remind,
      },
    ];
  }
  return [];
}

/** My own steps after going home: the drop-offs I make, getting home. */
function afterRows(board: Board | undefined, me: Attendee): PersonalRow[] {
  const mine = myCar(board, me.person.id);
  if (mine?.driving) {
    return [
      ...mine.car.passengers
        .filter((p) => p.stop === "home")
        .sort(byTime)
        .map((p): PersonalRow => ({
          key: `drop-${p.personId}`,
          at: p.at,
          kind: "dropoff",
          label: `Leteszed: ${p.name}`,
          sub: p.address ?? "nincs cím megadva",
          href: p.address ? mapsLink({ address: p.address }) : null,
        })),
      {
        key: "home",
        at: mine.car.schedule.end,
        kind: "home",
        label: `Hazaérsz (${mine.car.name})`,
        remind: mine.car.bundles.length ? `Az autóban marad: ${mine.car.bundles.map((b) => b.name).join(", ")}` : null,
      },
    ];
  }
  if (mine) return [{ key: "home", at: me.homeAt, kind: "home", label: `Hazaérsz: ${mine.car.driver?.name ?? "?"} hazavisz`, sub: mine.car.name }];
  if (me.disperse?.kind === "self") {
    return [{ key: "home", at: me.homeAt, kind: "home", label: "Hazaérsz saját úton", sub: me.disperseNote }];
  }
  return [];
}

export default async function MyDayPage() {
  const me = await requireMe();
  const joke = visitGreeting(me.name);
  const [settings, [people], [homes], [cars], [bundles], [venues], [templates], upcoming] = await Promise.all([
    getSettings(),
    db.select({ n: count() }).from(schema.person),
    db.select({ n: count() }).from(schema.person).where(isNotNull(schema.person.lat)),
    db.select({ n: count() }).from(schema.car),
    db.select({ n: count() }).from(schema.bundle),
    db.select({ n: count() }).from(schema.venue),
    db.select({ n: count() }).from(schema.template),
    db
      .select({
        id: schema.event.id,
        title: schema.event.title,
        showStart: schema.event.showStart,
        venue: schema.venue.name,
        attending: schema.eventPerson.attending,
      })
      .from(schema.event)
      .leftJoin(schema.venue, eq(schema.event.venueId, schema.venue.id))
      .leftJoin(schema.eventPerson, and(eq(schema.eventPerson.eventId, schema.event.id), eq(schema.eventPerson.personId, me.id)))
      .where(gte(schema.event.showStart, upcomingCutoff()))
      .orderBy(asc(schema.event.showStart))
      .limit(6),
  ]);
  const [next, ...later] = upcoming;
  const nextEvent = next ? await loadEvent(next.id) : null;
  const mine = nextEvent?.attendees.find((a) => a.person.id === me.id);
  const going = Boolean(mine?.ep.attending);
  const boardOf = (step: { id: string } | null | undefined) => (step ? nextEvent?.boards.find((b) => b.stepId === step.id) : undefined);
  const moves = nextEvent?.moves;
  const bring = nextEvent && going ? nextEvent.homeGear.filter((g) => g.personId === me.id).map((g) => g.name) : [];
  // The band's trips: my car, who rides with me (and who changes into it), what's in it.
  const tripDetails = new Map(
    (nextEvent && going ? nextEvent.boards.filter((b) => b.moveType === "band") : []).flatMap((b) => {
      const m = myCar(b, me.id);
      if (!m) return [];
      return [
        [
          b.stepId,
          {
            carName: m.car.name,
            color: m.car.color,
            driving: m.driving,
            driverName: m.car.driver?.name ?? null,
            people: m.car.passengers
              .filter((p) => p.personId !== me.id)
              .map((p) => ({ name: p.name, note: p.fromCar ? `átszáll ide: ${p.fromCar} autóból` : p.stop === "enroute" ? "útközben száll be / ki" : null })),
            gear: m.car.bundles.map((x) => x.name),
            fromCar: m.car.passengers.find((p) => p.personId === me.id)?.fromCar ?? null,
          },
        ] as const,
      ];
    }),
  );
  const issues = nextEvent && going ? nextEvent.boards.filter((b) => b.warnings.length > 0) : [];
  const personal =
    mine && going
      ? {
          before: beforeRows(boardOf(moves?.gather), mine, bring),
          after: afterRows(boardOf(moves?.disperse), mine),
          beforeStepId: moves?.gather?.id ?? null,
          afterStepId: moves?.disperse?.id ?? null,
        }
      : undefined;
  const venue = nextEvent?.venue ?? null;

  const steps = [
    { done: settings.practiceRoomLat != null, href: "/beallitasok", label: "Próbaterem címe (koordinátával)" },
    { done: people.n > 1, href: "/emberek", label: `Tagok és stáb felvétele (${people.n})` },
    { done: homes.n > 0, href: "/emberek", label: `Lakcímek (${homes.n}/${people.n})` },
    { done: cars.n > 0, href: "/autok", label: `Autók rendszámmal (${cars.n})` },
    { done: bundles.n > 0, href: "/cuccok", label: `Cuccok csoportosítva (${bundles.n})` },
    { done: venues.n > 0, href: "/helyszinek", label: `Helyszínek (${venues.n})` },
    { done: templates.n > 0, href: "/sablonok", label: `Koncertnap-sablon (${templates.n})` },
  ];
  const setupDone = steps.every((s) => s.done);
  const current = now();
  /** Where a band trip goes: the name and a Google Maps link, as for the people I pick up. */
  const placeOf = (s: ComputedStep) => {
    const p =
      s.moveTo === "venue"
        ? { name: venue?.name ?? "Helyszín", address: venue?.address ?? null, lat: venue?.lat, lng: venue?.lng }
        : s.moveTo === "practice_room"
          ? { name: "Próbaterem", address: settings.practiceRoomAddress, lat: settings.practiceRoomLat, lng: settings.practiceRoomLng }
          : { name: s.placeAddress ?? "Egyéb hely", address: s.placeAddress ?? null, lat: s.placeLat, lng: s.placeLng };
    return { name: p.name, address: p.address, href: p.address || p.lat != null ? mapsLink(p) : null };
  };
  const labelOf = (id: string) => nextEvent?.timeline.steps.find((s) => s.id === id)?.label ?? "?";
  /** Napom's run sheet; drawn at once without weather, then again when the forecast has arrived. */
  const runSheet = (weather: TimelineWeather | null) =>
    nextEvent && (
      <div>
        <WeatherSummary weather={weather} labelOf={labelOf} />
        <TimelineCompact
          steps={nextEvent.timeline.steps}
          venueName={venue?.name ?? "Helyszín"}
          now={current}
          weather={weather?.byStep}
          personal={personal}
          trips={tripDetails}
          placeOf={placeOf}
        />
      </div>
    );

  return (
    <>
      {joke ? (
        // Some members get a new one-liner on every visit.
        <h1 className="mb-4 text-base font-semibold tracking-tight text-balance" data-testid="greeting-joke">
          <span className="sr-only">Szia, {me.name}! </span>
          {joke}
        </h1>
      ) : (
        <PageHeader title={`Szia, ${me.name}!`} />
      )}
      {nextEvent ? (
        <section className="mb-4 flex flex-col gap-3 overflow-hidden rounded-xl border border-violet-200 p-4 dark:border-violet-900">
          <div className="-mx-4 -mt-4 flex items-center gap-3 bg-violet-50/60 px-4 py-3 dark:bg-violet-950/30">
            <DateTile date={nextEvent.event.showStart} />
            <div className="min-w-0">
            <div className="text-xs font-medium text-violet-800 uppercase dark:text-violet-300">Következő</div>
            <Link href={`/esemenyek/${nextEvent.event.id}`} className="text-lg font-semibold hover:underline">
              {nextEvent.event.title}
            </Link>
            <div className="text-sm text-muted-foreground capitalize">
              {formatDayLong(nextEvent.event.showStart)}
              {venue && ` · ${venue.name}`}
            </div>
            </div>
          </div>

          {/* The run sheet below already says when to leave; only what it can't say is noted here. */}
          {mine && (!going || !mine.leaveAt) && (
            <p className="text-sm text-muted-foreground" data-testid="my-leave">
              {!going ? "Erre nem jössz." : (mine.gatherNote ?? "Még nincs számolt indulási időd.")}
            </p>
          )}

          {issues.length > 0 && (
            <Link
              href={`/esemenyek/${nextEvent.event.id}`}
              className="flex gap-2 rounded-lg border border-amber-700 bg-amber-950/40 p-2 text-sm text-amber-200"
              data-testid="my-issues"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                Ellentmondás a beosztásban: {issues.map((b) => `${b.label} (${b.warnings.length})`).join(", ")}. Nézd meg az eseménynél.
              </span>
            </Link>
          )}

          <Suspense fallback={runSheet(null)}>
            <WithWeather steps={nextEvent.timeline.steps} places={weatherPlaces(nextEvent.start, venue, settings)}>
              {runSheet}
            </WithWeather>
          </Suspense>

          {venue && (
            <div className="flex flex-col gap-2 border-t pt-3 text-sm">
              {venue.address && <div className="text-muted-foreground">{venue.address}</div>}
              <ParkingInfo event={nextEvent.event} venue={venue} />
              <VenueActions venue={venue} detailsHref={`/esemenyek/${nextEvent.event.id}`} />
            </div>
          )}
        </section>
      ) : (
        <p className="mb-4 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
          Nincs közelgő esemény. <Link href="/esemenyek/uj" className="underline">Új esemény</Link>
        </p>
      )}

      {later.length > 0 && (
        <section className="mb-4">
          <SectionTitle icon={CalendarDays} color="violet" className="mb-2">Később</SectionTitle>
          <ul className="flex flex-col divide-y rounded-xl border">
            {later.map((e) => (
              <li key={e.id}>
                <Link href={`/esemenyek/${e.id}`} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-muted/40">
                  <span className="w-24 shrink-0 text-muted-foreground capitalize">{formatDayShort(e.showStart)}</span>
                  <span className="flex-1 truncate font-medium">{e.title}{e.venue && e.venue !== e.title ? ` · ${e.venue}` : ""}</span>
                  {e.attending === false && <span className="text-xs text-muted-foreground">nem jössz</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!setupDone && (
        <section className="rounded-xl border p-4">
          <SectionTitle icon={ListChecks} color="emerald" className="mb-1">Alapadatok</SectionTitle>
          <p className="mb-3 text-sm text-muted-foreground">
            Itt lesz a következő koncerted: mikor indulj, melyik autó, ki vezet, mit viszel. Előbb töltsük fel az alapokat:
          </p>
          <ul className="flex flex-col gap-1">
            {steps.map((s) => (
              <li key={s.label}>
                <Link href={s.href} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-muted">
                  {s.done ? <CheckCircle2 className="size-4 text-emerald-600" /> : <Circle className="size-4 text-muted-foreground" />}
                  <span className={s.done ? "text-muted-foreground" : ""}>{s.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
