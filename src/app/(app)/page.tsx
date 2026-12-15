import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { DateTile } from "@/components/date-tile";
import { SectionTitle } from "@/components/section-title";
import { ACCENTS } from "@/lib/colors";
import { phaseAccent } from "@/lib/phase";
import { cn } from "@/lib/utils";
import { ArrowRight, CalendarDays, CheckCircle2, Circle, ListChecks, ExternalLink, MapPin, Package, Phone } from "lucide-react";
import { and, asc, count, eq, gte, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { PageHeader } from "@/components/page-header";
import { VenueWeather } from "@/components/weather";
import { ParkingInfo } from "@/components/parking";
import { buttonVariants } from "@/components/ui/button";
import { mapsLink } from "@/lib/google";
import { getSettings } from "@/lib/settings";
import { requireMe } from "@/lib/session";
import { loadEvent, upcomingCutoff, type Board } from "@/lib/events";
import { formatDayLong, formatDayShort, formatTime } from "@/lib/time";
import type { BoardSeat } from "@/lib/events";

/** The car I'm in on a leg, with my role and who else is in it. */
function myCar(board: Board, meId: string) {
  for (const c of board.cars) {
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

/** The driver's stops: pick-ups on the way there, drop-offs on the way back, in driving order. */
function StopList({ title, seats, testId }: { title: string; seats: BoardSeat[]; testId: string }) {
  const stops = seats
    .filter((p) => p.stop !== "none")
    .sort((x, y) => (x.at?.getTime() ?? Infinity) - (y.at?.getTime() ?? Infinity));
  if (!stops.length) return null;
  return (
    <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3 dark:border-indigo-900 dark:bg-indigo-950/30" data-testid={testId}>
      <div className="mb-1 text-xs font-medium text-indigo-800 uppercase dark:text-indigo-300">{title}</div>
      <ol className="flex flex-col gap-1.5 text-sm">
        {stops.map((p) => (
          <li key={p.seatId} className="flex gap-2">
            <Avatar name={p.name} seed={p.personId} pictureId={p.pictureId} size="sm" />
            <span className="w-12 shrink-0 font-mono font-semibold tabular-nums">{p.at ? formatTime(p.at) : "?"}</span>
            <div className="min-w-0">
              <div className="font-medium">{p.name}</div>
              {p.stop === "home" && p.address ? (
                <Link
                  href={mapsLink({ address: p.address })}
                  target="_blank"
                  className="flex items-center gap-1 text-muted-foreground underline-offset-2 hover:underline"
                >
                  <MapPin className="size-3 shrink-0" /> {p.address}
                </Link>
              ) : (
                <div className="text-muted-foreground">{p.stop === "enroute" ? "útközben" : "nincs cím megadva"}</div>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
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
  const out = nextEvent && going ? myCar(nextEvent.boards.out, me.id) : null;
  const back = nextEvent && going && nextEvent.event.endMode === "return" ? myCar(nextEvent.boards.back, me.id) : null;
  const bring = nextEvent && going ? nextEvent.boards.out.broughtBy.filter((b) => b.personName === me.name) : [];
  const active = nextEvent?.timeline.steps.filter((s) => s.start && s.skipReason === null) ?? [];
  const dayEnd = active.at(-1)?.end ?? null;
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
                    {mine.plan.kind === "pickup" ? `Légy kész ${formatTime(mine.leaveAt)}-kor` : `Indulj ${formatTime(mine.leaveAt)}-kor`}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {mine.plan.kind === "driver"
                      ? `Te vezeted: ${mine.car?.plate}${mine.car?.model ? ` (${mine.car.model})` : ""}`
                      : mine.plan.kind === "pickup"
                        ? `${mine.car?.driverName ?? "?"} vesz fel: ${mine.car?.plate}`
                        : `${mine.origin ?? "otthonról"} → ${mine.target?.place === "venue" ? venue?.name ?? "helyszín" : nextEvent.startLabel}${mine.ep.travelMin ? ` · ${mine.ep.travelMin} perc` : ""}${mine.plan.kind === "passenger" ? ` · utána ${mine.car?.plate}` : ""}`}
                  </div>
                </>
              ) : (
                <span className="text-sm text-muted-foreground">{mine.ep.travelNote ?? "Még nincs számolt indulási időd."}</span>
              )}
            </div>
          )}

          {out?.driving && <StopList title="Felveszed" seats={out.car.passengers} testId="my-pickups" />}
          {back?.driving && <StopList title="Visszaúton kiteszed" seats={back.car.passengers} testId="my-dropoffs" />}

          {going && (out || back || bring.length > 0) && (
            <div className="flex flex-col gap-1.5 text-sm">
              {out && (
                <div className={cn("flex gap-2 rounded-lg border-l-4 p-2", ACCENTS[out.car.color].border, ACCENTS[out.car.color].soft)} data-testid="my-car-out">
                  <Avatar kind="car" name={out.car.plate} pictureId={out.car.pictureId} color={out.car.color} size="sm" />
                  <div>
                    <span className="font-medium">Oda: <span className="font-mono">{out.car.plate}</span></span>
                    {out.driving ? " · te vezetsz" : ""}
                    {out.others.length > 0 && <span className="text-muted-foreground"> · veled: {out.others.join(", ")}</span>}
                    {out.car.bundles.length > 0 && (
                      <div className="text-muted-foreground">Az autóban: {out.car.bundles.map((b) => b.name).join(", ")}</div>
                    )}
                  </div>
                </div>
              )}
              {back && (
                <div className={cn("flex gap-2 rounded-lg border-l-4 p-2", ACCENTS[back.car.color].border, ACCENTS[back.car.color].soft)} data-testid="my-car-back">
                  <Avatar kind="car" name={back.car.plate} pictureId={back.car.pictureId} color={back.car.color} size="sm" />
                  <div>
                    <span className="font-medium">Vissza: <span className="font-mono">{back.car.plate}</span></span>
                    {back.driving ? " · te vezetsz" : ""}
                    {back.others.length > 0 && <span className="text-muted-foreground"> · veled: {back.others.join(", ")}</span>}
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

          <ol className="flex flex-col gap-0.5 text-sm">
            {active.map((s) => (
              <li key={s.id} className={cn("flex items-center gap-2", s.kind === "show" && "font-semibold")}>
                <span className={cn("h-4 w-1 rounded-full", phaseAccent(s.kind).dot)} aria-hidden />
                <span className={cn("w-11 font-mono tabular-nums", s.kind === "show" && phaseAccent(s.kind).text)}>{formatTime(s.start!)}</span>
                {s.label}
              </li>
            ))}
          </ol>
          {dayEnd && (
            <div className="text-sm" data-testid="day-end">
              <span className="font-medium">Várható vége:</span> {formatTime(dayEnd)}
              {nextEvent.event.endMode === "continue" && <span className="text-muted-foreground"> (tovább megyünk, a cucc az autókban marad)</span>}
            </div>
          )}

          <VenueWeather venue={venue} steps={nextEvent.timeline.steps} />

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
