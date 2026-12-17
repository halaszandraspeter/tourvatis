import { Fragment, Suspense } from "react";
import { Clock, History } from "lucide-react";
import { HEAD_BUTTON, SECTION_HEAD, SectionTitle } from "@/components/section-title";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, count, eq } from "drizzle-orm";
import { AlertTriangle, Check, ExternalLink, MapPin, Pencil, Phone, Plus, TimerReset } from "lucide-react";
import { Modal } from "@/components/modal";
import { ChoiceSheet } from "@/components/choice-sheet";
import { db, schema } from "@/db";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { DeleteButton } from "@/components/confirm-actions";
import { PageHeader } from "@/components/page-header";
import { WeatherSummary, WithWeather } from "@/components/weather";
import { weatherPlaces } from "@/lib/weather";
import type { TimelineWeather } from "@/lib/weather";
import { ParkingInfo } from "@/components/parking";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateTime24 } from "@/components/datetime24";
import { loadEvent } from "@/lib/events";
import { loadLog } from "@/lib/changelog";
import { isUuid } from "@/lib/form-data";
import { hasGoogleKey, mapsLink } from "@/lib/google";
import { movePlaceLabel } from "@/lib/labels";
import type { Board } from "@/lib/events";
import type { TimelineWarning } from "@/lib/timeline";
import { formatDateTime, formatDayLong, formatTime, now, toLocalInput } from "@/lib/time";
import { requireMe } from "@/lib/session";
import { cn } from "@/lib/utils";
import { deleteEvent, refreshRoutes, updateEventBasics } from "../actions";
import { AttendeeList } from "./attendees";
import { MoveBoard } from "./car-board";
import { GearList } from "./gear-list";
import { TimelineView } from "./timeline-view";
import { TimelineEditor } from "./timeline-editor";
import { stepAccent } from "@/lib/phase";
import { stepLabel } from "@/lib/timeline";

/** "2 autó · 3 saját úton": what a move's board says at a glance. */
function summaryOf(b: Board) {
  const parts: string[] = [];
  if (b.cars.length) parts.push(`${b.cars.length} autó`);
  if (b.poolPeople.length) parts.push(`${b.poolPeople.length} ${b.moveType === "band" ? "nincs autóban" : "saját úton"}`);
  if (b.gear && b.poolBundles.length) parts.push(`${b.poolBundles.length} cucc nincs bepakolva`);
  if (b.warnings.length) parts.push(`⚠ ${b.warnings.length} ellentmondás`);
  return parts.join(" · ") || null;
}

export default async function EventPage({ params, searchParams }: PageProps<"/esemenyek/[id]">) {
  const { id } = await params;
  /** Edit mode for the run sheet (?szerkesztes=1): reorder, retime, rename, add and delete steps. */
  const editing = (await searchParams).szerkesztes === "1";
  if (!isUuid(id)) notFound();
  const data = await loadEvent(id);
  if (!data) notFound();
  const { event, venue, timeline, attendees, settings, boards, start, startLabel, previous, next, needs, needDuplicates } = data;
  const [venues, people, me, log, allBundles, gearTemplates] = await Promise.all([
    db.select({ id: schema.venue.id, name: schema.venue.name }).from(schema.venue).orderBy(asc(schema.venue.name)),
    db
      .select({ id: schema.person.id, name: schema.person.name, role: schema.person.role, pictureId: schema.person.pictureId, color: schema.person.color })
      .from(schema.person)
      .where(eq(schema.person.active, true))
      .orderBy(asc(schema.person.role), asc(schema.person.name)),
    requireMe(),
    loadLog({ entityId: id, limit: 8 }),
    db
      .select({
        id: schema.bundle.id,
        name: schema.bundle.name,
        kind: schema.bundle.kind,
        size: schema.bundle.size,
        pictureId: schema.bundle.pictureId,
        home: schema.bundle.home,
        homePersonId: schema.bundle.homePersonId,
        homePerson: schema.person.name,
        ownerId: schema.bundle.ownerId,
      })
      .from(schema.bundle)
      .leftJoin(schema.person, eq(schema.bundle.homePersonId, schema.person.id))
      .orderBy(asc(schema.bundle.name)),
    db
      .select({ id: schema.gearTemplate.id, name: schema.gearTemplate.name, n: count(schema.gearTemplateBundle.bundleId) })
      .from(schema.gearTemplate)
      .leftJoin(schema.gearTemplateBundle, eq(schema.gearTemplateBundle.templateId, schema.gearTemplate.id))
      .groupBy(schema.gearTemplate.id, schema.gearTemplate.name)
      .orderBy(asc(schema.gearTemplate.name)),
  ]);
  const neededIds = new Set(needs.map((n) => n.bundleId));
  const attendeeIds = new Set(attendees.map((a) => a.person.id));
  const others = people.filter((p) => !attendeeIds.has(p.id));
  // Everyone active who is not coming yet: putting them into a car adds them to the event.
  const comingIds = new Set(attendees.filter((a) => a.ep.attending).map((a) => a.person.id));
  const candidates = people.filter((p) => !comingIds.has(p.id)).map((p) => ({ personId: p.id, name: p.name, pictureId: p.pictureId, color: p.color, crew: p.role === "crew" }));

  const label = (stepId: string) => timeline.steps.find((s) => s.id === stepId)?.label ?? "?";
  const attendingPeople = attendees.filter((a) => a.ep.attending).map((a) => ({ personId: a.person.id, name: a.person.name, pictureId: a.person.pictureId, color: a.person.color }));
  // Who / what stays behind on a band trip: people not in a car, and needed gear not packed
  // (without a gear list on the first gear trip, "needed" would be everything, so skip it then).
  const firstGearStep = boards.find((b) => b.gear)?.stepId;
  // Gyülekezés / Hazaindulás: people whose way there / home isn't set up yet.
  /** What stays behind on a trip, counted (people, containers, single items). */
  const leftBehind = (b: (typeof boards)[number]) => {
    if (b.moveType !== "band") return { people: b.poolPeople.filter((p) => !p.mode).length, containers: 0, items: 0 };
    const gear = b.gear && (needs.length > 0 || b.stepId !== firstGearStep) ? b.poolBundles : [];
    return { people: b.poolPeople.length, containers: gear.filter((x) => x.container).length, items: gear.filter((x) => !x.container).length };
  };
  const moves = new Map(
    boards.map((b) => [
      b.stepId,
      { board: <MoveBoard key={b.stepId} board={b} attending={attendingPeople} candidates={candidates} googleEnabled={hasGoogleKey()} />, summary: summaryOf(b), left: leftBehind(b), leftLabel: b.moveType === "band" ? "Lemarad" : "Még nincs beosztva" },
    ]),
  );
  const warningText = (w: TimelineWarning) =>
    w.type === "overlap"
      ? `${w.minutes} perc ütközés: „${label(w.stepId)}” még tart, amikor „${label(w.nextStepId)}” kezdődik.`
      : w.type === "gap"
        ? `${w.minutes} perc üresjárat „${label(w.stepId)}” után.`
        : "Nincs „Koncert” lépés, az első lépéstől számolunk.";
  const overlaps = timeline.warnings.filter((w) => w.type !== "gap");
  const current = now();
  /** The run sheet; drawn at once without weather, then again when the forecast has arrived. */
  const runSheet = (weather: TimelineWeather | null) => (
    <>
      <WeatherSummary weather={weather} labelOf={label} />
      <TimelineView
        steps={timeline.steps}
        warnings={timeline.warnings}
        startPlace={startLabel === "próbaterem" ? "Próbaterem" : startLabel}
        venueName={venue?.name ?? "Helyszín"}
        now={current}
        weather={weather?.byStep}
        moves={moves}
      />
    </>
  );

  return (
    <div className="max-w-2xl">
      <PageHeader title={event.title} back="/esemenyek">
        <Modal label="Esemény szerkesztése" iconOnly icon={<Pencil />} title="Esemény szerkesztése" testId="edit">
          <ActionForm action={updateEventBasics} footer={<DeleteButton action={deleteEvent} id={event.id} name={event.title} redirectTo="/esemenyek" />}>
            <input type="hidden" name="id" value={event.id} />
            <Field label="Név" htmlFor="title">
              <Input id="title" name="title" defaultValue={event.title} required />
            </Field>
            <Field label="Koncert kezdete" htmlFor="showStart">
              <DateTime24 id="showStart" name="showStart" defaultValue={toLocalInput(event.showStart)} required />
            </Field>
            <Field label="Helyszín" htmlFor="venueId">
              <ChoiceSheet
                name="venueId"
                id="venueId"
                title="Helyszín"
                testId="venue"
                defaultValue={event.venueId ?? ""}
                choices={[
                  { value: "", label: "Nincs helyszín", icon: <MapPin className="size-5 shrink-0 text-muted-foreground" aria-hidden /> },
                  ...venues.map((v) => ({ value: v.id, label: v.name, icon: <MapPin className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden /> })),
                ]}
              />
            </Field>
          </ActionForm>
        </Modal>
      </PageHeader>

      <section className="mb-4 flex flex-col gap-2 rounded-xl border border-violet-200 bg-violet-50/40 p-4 text-sm dark:border-violet-900 dark:bg-violet-950/20">
        <div className="flex flex-wrap items-baseline gap-x-2 text-base font-medium">
          <span className="capitalize">{formatDayLong(event.showStart)}</span>
          <span className="rounded-md bg-violet-600 px-1.5 font-mono text-sm text-white tabular-nums">{formatTime(event.showStart)}</span>
        </div>
        {venue ? (
          <>
            <div>
              <Link href={`/helyszinek/${venue.id}`} className="font-medium underline-offset-2 hover:underline">{venue.name}</Link>
              {venue.address && <span className="text-muted-foreground"> · {venue.address}</span>}
            </div>
            {venue.notes && <div className="text-muted-foreground">{venue.notes}</div>}
            <div className="flex flex-wrap gap-2 pt-1">
              {venue.address && (
                <Link href={mapsLink(venue)} target="_blank" className={buttonVariants({ variant: "outline" })}>
                  <ExternalLink /> Térkép
                </Link>
              )}
              {venue.contactPhone && (
                <Link href={`tel:${venue.contactPhone}`} className={buttonVariants({ variant: "outline" })}>
                  <Phone /> {venue.contactName ?? "Kapcsolattartó"}
                </Link>
              )}
            </div>
          </>
        ) : (
          <div className="text-muted-foreground">Nincs helyszín megadva.</div>
        )}
        <ParkingInfo event={event} venue={venue} />
        {event.notes && <div className="whitespace-pre-line">{event.notes}</div>}
        {(start.mode !== "practice_room" || next.length > 0) && (
          <div className="flex flex-col gap-1 border-t pt-2" data-testid="chain">
            {start.mode === "previous_event" && previous && (
              <div>
                <span className="font-medium">Folytatás:</span>{" "}
                <Link href={`/esemenyek/${previous.id}`} className="underline">{previous.title}</Link>
                <span className="text-muted-foreground"> ({formatDateTime(previous.showStart)}) helyszínéről indulunk, a cucc az autókban marad.</span>
              </div>
            )}
            {start.mode === "custom" && (
              <div>
                <span className="font-medium">Indulás innen:</span> {start.address}
                <span className="text-muted-foreground"> (a cucc az autókban van)</span>
              </div>
            )}
            {next.map((n) => (
              <div key={n.id}>
                <span className="font-medium">Utána:</span>{" "}
                <Link href={`/esemenyek/${n.id}`} className="underline">{n.title}</Link>
                <span className="text-muted-foreground"> ({formatDateTime(n.showStart)})</span>
              </div>
            ))}
          </div>
        )}
        {event.endMode === "continue" && next.length === 0 && (
          <div className="border-t pt-2">
            <Link href={`/esemenyek/uj?from=${event.id}`} className={buttonVariants({ variant: "outline" })}>
              <Plus /> Következő koncert innen
            </Link>
          </div>
        )}
      </section>

      {overlaps.length > 0 && (
        <div className="mb-4 flex flex-col gap-1 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {overlaps.map((w, i) => (
            <p key={i} className="flex gap-2"><AlertTriangle className="size-4 shrink-0" /> {warningText(w)}</p>
          ))}
        </div>
      )}

      {/* Title left, actions right on one line; on phones the actions are icons only. */}
      <div className={cn(SECTION_HEAD, "mt-8")}>
        <SectionTitle icon={Clock} color="sky" size="lg">Menetrend</SectionTitle>
        <form action={refreshRoutes} className="ml-auto">
          <input type="hidden" name="id" value={event.id} />
          <SubmitButton variant="outline" label="Menetidők újraszámolása" className={HEAD_BUTTON}>
            <TimerReset /> <span className="max-sm:sr-only">Menetidők frissítése</span>
          </SubmitButton>
        </form>
        {/* Toggles the run sheet between reading and editing (same button to go back). */}
        <Link
          href={editing ? `/esemenyek/${event.id}` : `/esemenyek/${event.id}?szerkesztes=1`}
          scroll={false}
          replace
          className={cn(buttonVariants({ variant: editing ? "default" : "outline", size: "lg" }), HEAD_BUTTON)}
          aria-pressed={editing}
          aria-label={editing ? "Szerkesztés vége" : "Menetrend szerkesztése"}
          title={editing ? "Szerkesztés vége" : "Menetrend szerkesztése"}
          data-testid="timeline-edit-toggle"
        >
          {editing ? <Check /> : <Pencil />}
          <span className="max-sm:sr-only">{editing ? "Kész" : "Szerkesztés"}</span>
        </Link>
      </div>
      <p className="mb-2 text-xs text-muted-foreground">
        {event.routesComputedAt ? `Menetidők számolva: ${formatDateTime(event.routesComputedAt)}.` : "Menetidők még nincsenek számolva."}
        {event.routesNote && <span className="text-amber-800 dark:text-amber-400"> {event.routesNote}</span>}
      </p>
      {(() => {
        // Trips to / from "Egyéb hely" (e.g. a template's hotel) need the address on the event.
        const google = hasGoogleKey();
        const missing = timeline.steps.filter(
          (s) =>
            s.moveType === "band" &&
            s.skipReason === null &&
            (s.moveFrom === "custom" || s.moveTo === "custom") &&
            (!s.placeAddress?.trim() || (google && s.placeLat == null)),
        );
        if (!missing.length) return null;
        return (
          <div role="alert" data-testid="missing-place" className="mb-3 flex gap-2.5 rounded-xl border border-amber-500/60 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <div className="flex min-w-0 flex-col gap-1.5">
              <p>
                <span className="font-medium">Add meg az egyéb hely címét</span>{" "}
                ({missing.map((s) => stepLabel(s)).join(", ")}). Amíg nincs meg, erre az útra nem számolunk menetidőt és útvonalat, csak becsült idővel tervezünk.
              </p>
              {!editing && (
                <Link href={`/esemenyek/${event.id}?szerkesztes=1`} scroll={false} replace className="w-fit font-medium underline underline-offset-2">
                  Cím megadása a menetrendben
                </Link>
              )}
              {editing && <p className="text-xs opacity-80">Koppints az utazás nevére, és válaszd ki a címet.</p>}
            </div>
          </div>
        );
      })()}
      {timeline.preload && (
        <div className="mb-2 rounded-xl border border-dashed px-3 py-2.5 text-sm">
          <span className="font-medium capitalize">{formatDayLong(timeline.preload.start)}</span>
          <span className="ml-2 font-mono tabular-nums">{formatTime(timeline.preload.start)}–{formatTime(timeline.preload.end)}</span>
          <span className="ml-2">Előpakolás a próbateremben</span>
        </div>
      )}
      {editing ? (
        <TimelineEditor
          eventId={event.id}
          googleEnabled={hasGoogleKey()}
          steps={timeline.steps.map((s) => {
            const a = stepAccent(s);
            const place = (p: string | null) =>
              p === "venue" ? (venue?.name ?? "Helyszín") : p === "custom" ? (s.placeAddress ?? "Egyéb hely") : p ? movePlaceLabel[p as keyof typeof movePlaceLabel] : "?";
            return {
              id: s.id,
              kind: s.kind,
              label: stepLabel(s),
              rawLabel: s.label,
              time: s.start ? formatTime(s.start) : "",
              startIso: s.start?.toISOString() ?? "",
              durationMin: s.durationMin,
              effectiveMin: s.effectiveMin,
              pinned: Boolean(s.pinnedAt),
              skipped: s.skipReason !== null,
              moveFrom: s.moveFrom ?? null,
              moveTo: s.moveTo ?? null,
              band: s.moveType === "band",
              placeAddress: s.placeAddress ?? null,
              placeLat: s.placeLat ?? null,
              placeLng: s.placeLng ?? null,
              route: s.kind === "move" ? `${place(s.moveFrom ?? null)} → ${place(s.moveTo ?? null)}` : null,
              packRole: s.packRole ?? null,
              accent: { soft: a.soft, text: a.text, border: a.border },
            };
          })}
        />
      ) : (
        <Suspense fallback={runSheet(null)}>
          <WithWeather steps={timeline.steps} places={weatherPlaces(start, venue, settings)}>
            {runSheet}
          </WithWeather>
        </Suspense>
      )}

      <AttendeeList
        eventId={event.id}
        attendees={attendees}
        others={others}
        arrivalBufferMin={settings.arrivalBufferMin}
        meId={me.id}
        startLabel={boards.find((b) => b.moveType === "gather")?.toLabel ?? startLabel}
      />

      <GearList eventId={event.id} needs={needs} addable={allBundles.filter((b) => !neededIds.has(b.id))} templates={gearTemplates} people={people} hasGearMove={boards.some((b) => b.gear)} duplicates={needDuplicates} />


      {log.rows.length > 0 && (
        <details className="mt-6 rounded-xl border" data-testid="event-log">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-medium">
            <History className="size-4" /> Legutóbbi változások
          </summary>
          <div className="border-t p-3">
            <ul className="flex flex-col gap-0.5 text-sm">
              {log.rows.map(({ log: l, actor }) => (
                <li key={l.id}>
                  <span className="text-muted-foreground tabular-nums">{formatDateTime(l.at)}</span>{" "}
                  <span className="font-medium">{actor ?? "?"}</span>: {l.summary}
                </li>
              ))}
            </ul>
            {log.more && <Link href="/naplo?mi=esemenyek" className="text-sm underline">Teljes napló</Link>}
          </div>
        </details>
      )}

    </div>
  );
}
