import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { DateTile } from "@/components/date-tile";
import { SectionTitle } from "@/components/section-title";
import { ACCENTS } from "@/lib/colors";
import { cn } from "@/lib/utils";
import { ArrowRight, CalendarDays, CheckCircle2, Circle, ListChecks, ExternalLink, Package, Phone } from "lucide-react";
import { and, asc, count, eq, gte, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { PageHeader } from "@/components/page-header";
import { Suspense } from "react";
import { WeatherSummary, WithWeather } from "@/components/weather";
import { weatherPlaces, type TimelineWeather } from "@/lib/weather";
import { ParkingInfo } from "@/components/parking";
import { buttonVariants } from "@/components/ui/button";
import { mapsLink } from "@/lib/google";
import { getSettings } from "@/lib/settings";
import { requireMe } from "@/lib/session";
import { loadEvent, upcomingCutoff, type Attendee, type Board } from "@/lib/events";
import { formatDayLong, formatDayShort, formatTime, now } from "@/lib/time";
import { TimelineCompact, type PersonalRow } from "@/components/timeline-compact";
import { KeyTimes } from "@/components/key-times";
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
function beforeRows(board: Board | undefined, me: Attendee): PersonalRow[] {
  const mine = myCar(board, me.person.id);
  if (mine?.driving) {
    return [
      { key: "leave", at: mine.car.schedule.start, kind: "leave", label: `Indulás otthonról · te vezetsz (${mine.car.name})` },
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
        ? { key: "leave", at: seat.at, kind: "pickup", label: `Légy kész: ${mine.car.driver?.name ?? "?"} felvesz`, sub: mine.car.name }
        : { key: "leave", at: mine.car.schedule.start, kind: "leave", label: `Indulás ${mine.car.driver?.name ?? "?"} autójával`, sub: mine.car.name },
    ];
  }
  if (me.gather?.kind === "self") {
    return [
      {
        key: "leave",
        at: me.leaveAt,
        kind: "leave",
        label: me.ep.goesDirect ? "Indulás otthonról, egyenesen a helyszínre" : "Indulás otthonról",
        sub: me.gatherNote ?? (me.gather.travelMin != null ? `${me.gather.travelMin} perc saját úton` : null),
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
          label: `Kiteszed: ${p.name}`,
          sub: p.address ?? "nincs cím megadva",
          href: p.address ? mapsLink({ address: p.address }) : null,
        })),
      { key: "home", at: mine.car.schedule.end, kind: "home", label: `Hazaérsz (${mine.car.name})` },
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
  const out = nextEvent && going ? myCar(boardOf(moves?.out), me.id) : null;
  const back = nextEvent && going ? myCar(boardOf(moves?.back), me.id) : null;
  const bring = nextEvent && going ? nextEvent.boards.flatMap((b) => b.broughtBy).filter((b) => b.personName === me.name) : [];
  const personal =
    mine && going
      ? {
          before: beforeRows(boardOf(moves?.gather), mine),
          after: afterRows(boardOf(moves?.disperse), mine),
          beforeStepId: moves?.gather?.id ?? null,
          afterStepId: moves?.disperse?.id ?? null,
        }
      : undefined;
  const gatherMine = mine && going ? myCar(boardOf(moves?.gather), me.id) : null;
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
  const labelOf = (id: string) => nextEvent?.timeline.steps.find((s) => s.id === id)?.label ?? "?";
  /** Napom's run sheet; drawn at once without weather, then again when the forecast has arrived. */
  const runSheet = (weather: TimelineWeather | null) =>
    nextEvent && (
      <div>
        <KeyTimes steps={nextEvent.timeline.steps} className="mb-2" />
        <WeatherSummary weather={weather} labelOf={labelOf} />
        <TimelineCompact steps={nextEvent.timeline.steps} venueName={venue?.name ?? "Helyszín"} now={current} weather={weather?.byStep} personal={personal} />
      </div>
    );

  return (
    <>
      <PageHeader title={`Szia, ${me.name}!`} />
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

          {mine && (
            <div className="rounded-lg border-l-4 border-primary bg-primary/10 p-3" data-testid="my-leave">
              {!going ? (
                <span className="text-sm">Erre nem jössz.</span>
              ) : mine.leaveAt ? (
                <>
                  <div className="text-2xl font-bold text-primary tabular-nums">
                    {mine.gather?.kind === "rider" && mine.gather.stop === "home" ? `Légy kész ${formatTime(mine.leaveAt)}-kor` : `Indulj ${formatTime(mine.leaveAt)}-kor`}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {mine.gather?.kind === "driver"
                      ? `Te vezeted: ${gatherMine?.car.name ?? "?"}${gatherMine?.car.model ? ` (${gatherMine.car.model})` : ""}`
                      : mine.gather?.kind === "rider"
                        ? `${gatherMine?.car.driver?.name ?? "?"} ${mine.gather.stop === "home" ? "vesz fel" : "autójával"}: ${gatherMine?.car.name ?? "?"}`
                        : `${mine.origin ?? "otthonról"} → ${mine.ep.goesDirect ? (venue?.name ?? "helyszín") : nextEvent.startLabel}${mine.gather?.kind === "self" && mine.gather.travelMin ? ` · ${mine.gather.travelMin} perc` : ""}`}
                    {mine.homeAt && <span data-testid="my-home"> · haza kb. {formatTime(mine.homeAt)}</span>}
                  </div>
                </>
              ) : (
                <span className="text-sm text-muted-foreground">{mine.gatherNote ?? "Még nincs számolt indulási időd."}</span>
              )}
            </div>
          )}

          {going && (out || bring.length > 0) && (
            <div className="flex flex-col gap-1.5 text-sm">
              {out && (
                <div className={cn("flex gap-2 rounded-lg border-l-4 p-2", ACCENTS[out.car.color].border, ACCENTS[out.car.color].soft)} data-testid="my-car-out">
                  <Avatar kind="car" name={out.car.name} pictureId={out.car.pictureId} color={out.car.color} size="sm" />
                  <div>
                    <span className="font-medium">Oda: <span className="font-mono">{out.car.name}</span></span>
                    {out.driving ? " · te vezetsz" : ""}
                    {out.others.length > 0 && <span className="text-muted-foreground"> · veled: {out.others.join(", ")}</span>}
                    {out.car.bundles.length > 0 && (
                      <div className="text-muted-foreground">Az autóban: {out.car.bundles.map((b) => b.name).join(", ")}</div>
                    )}
                  </div>
                </div>
              )}
              {bring.length > 0 && (
                <div className="flex gap-2 rounded-lg border-l-4 border-amber-400 bg-amber-50 p-2 dark:border-amber-700 dark:bg-amber-950/40">
                  <Package className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" />
                  <div><span className="font-medium">Te hozod:</span> {bring.map((b) => b.name).join(", ")}</div>
                </div>
              )}
            </div>
          )}

          <Suspense fallback={runSheet(null)}>
            <WithWeather steps={nextEvent.timeline.steps} places={weatherPlaces(nextEvent.start, venue, settings)}>
              {runSheet}
            </WithWeather>
          </Suspense>

          {going && back && (
            <div className={cn("flex gap-2 rounded-lg border-l-4 p-2", ACCENTS[back.car.color].border, ACCENTS[back.car.color].soft)} data-testid="my-car-back">
              <Avatar kind="car" name={back.car.name} pictureId={back.car.pictureId} color={back.car.color} size="sm" />
              <div>
                <span className="font-medium">Vissza: <span className="font-mono">{back.car.name}</span></span>
                {back.driving ? " · te vezetsz" : ""}
                {back.others.length > 0 && <span className="text-muted-foreground"> · veled: {back.others.join(", ")}</span>}
              </div>
            </div>
          )}

          {venue && (
            <div className="flex flex-col gap-2 border-t pt-3 text-sm">
              {venue.address && <div className="text-muted-foreground">{venue.address}</div>}
              <ParkingInfo event={nextEvent.event} venue={venue} />
              <div className="flex flex-wrap gap-2">
                {venue.address && (
                  <Link href={mapsLink(venue)} target="_blank" className={buttonVariants({ variant: "outline", size: "sm" })}>
                    <ExternalLink /> Térkép
                  </Link>
                )}
                {venue.contactPhone && (
                  <Link href={`tel:${venue.contactPhone}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                    <Phone /> {venue.contactName ?? "Kapcsolattartó"}
                  </Link>
                )}
                <Link href={`/esemenyek/${nextEvent.event.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  Részletek <ArrowRight />
                </Link>
              </div>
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
