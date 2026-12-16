import { Fragment, Suspense } from "react";
import { Clock, History } from "lucide-react";
import { SectionTitle } from "@/components/section-title";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, lt, ne } from "drizzle-orm";
import { AlertTriangle, ExternalLink, Phone, Plus, RefreshCw, Settings2 } from "lucide-react";
import { db, schema } from "@/db";
import { AddressInput } from "@/components/address-input";
import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/form";
import { DeleteButton } from "@/components/confirm-actions";
import { PageHeader } from "@/components/page-header";
import { WeatherSummary, WithWeather } from "@/components/weather";
import { weatherPlaces } from "@/lib/weather";
import type { TimelineWeather } from "@/lib/weather";
import { AutoSaveForm } from "@/components/autosave-form";
import { ParkingInfo } from "@/components/parking";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateTime24 } from "@/components/datetime24";
import { Textarea } from "@/components/ui/textarea";
import { loadEvent } from "@/lib/events";
import { loadLog } from "@/lib/changelog";
import { isUuid } from "@/lib/form-data";
import { hasGoogleKey, mapsLink } from "@/lib/google";
import { endModeLabel, movePlaceLabel, movePlaces, startModeLabel, stepKindLabel } from "@/lib/labels";
import type { Board } from "@/lib/events";
import type { TimelineWarning } from "@/lib/timeline";
import { formatDateTime, formatDayLong, formatTime, now, toLocalInput } from "@/lib/time";
import { requireMe } from "@/lib/session";
import { addStep, deleteEvent, refreshRoutes, updateEvent } from "../actions";
import { AttendeeList } from "./attendees";
import { MoveBoard } from "./car-board";
import { GearList } from "./gear-list";
import { TimelineView } from "./timeline-view";
import { KeyTimes } from "@/components/key-times";

/** "2 autó · 3 saját úton": what a move's board says at a glance. */
function summaryOf(b: Board) {
  const parts: string[] = [];
  if (b.cars.length) parts.push(`${b.cars.length} autó`);
  if (b.poolPeople.length) parts.push(`${b.poolPeople.length} ${b.moveType === "band" ? "nincs autóban" : "saját úton"}`);
  if (b.gear && b.poolBundles.length) parts.push(`${b.poolBundles.length} cucc nincs bepakolva`);
  if (b.warnings.length) parts.push(`⚠ ${b.warnings.length} ellentmondás`);
  return parts.join(" · ") || null;
}

export default async function EventPage({ params }: PageProps<"/esemenyek/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const data = await loadEvent(id);
  if (!data) notFound();
  const { event, venue, timeline, attendees, settings, boards, start, startLabel, previous, next, needs, needDuplicates } = data;
  const [venues, people, me, earlier, log, allBundles, gearTemplates] = await Promise.all([
    db.select({ id: schema.venue.id, name: schema.venue.name }).from(schema.venue).orderBy(asc(schema.venue.name)),
    db
      .select({ id: schema.person.id, name: schema.person.name, role: schema.person.role })
      .from(schema.person)
      .where(eq(schema.person.active, true))
      .orderBy(asc(schema.person.role), asc(schema.person.name)),
    requireMe(),
    db
      .select({ id: schema.event.id, title: schema.event.title, showStart: schema.event.showStart })
      .from(schema.event)
      .where(and(lt(schema.event.showStart, event.showStart), ne(schema.event.id, event.id)))
      .orderBy(desc(schema.event.showStart))
      .limit(20),
    loadLog({ entityId: id, limit: 8 }),
    db.select({ id: schema.bundle.id, name: schema.bundle.name }).from(schema.bundle).orderBy(asc(schema.bundle.name)),
    db.select({ id: schema.gearTemplate.id, name: schema.gearTemplate.name }).from(schema.gearTemplate).orderBy(asc(schema.gearTemplate.name)),
  ]);
  const neededIds = new Set(needs.map((n) => n.bundleId));
  const attendeeIds = new Set(attendees.map((a) => a.person.id));
  const others = people.filter((p) => !attendeeIds.has(p.id));
  // Everyone active who is not coming yet: putting them into a car adds them to the event.
  const comingIds = new Set(attendees.filter((a) => a.ep.attending).map((a) => a.person.id));
  const candidates = people.filter((p) => !comingIds.has(p.id)).map((p) => ({ personId: p.id, name: p.name, crew: p.role === "crew" }));

  const label = (stepId: string) => timeline.steps.find((s) => s.id === stepId)?.label ?? "?";
  const attendingPeople = attendees.filter((a) => a.ep.attending).map((a) => ({ personId: a.person.id, name: a.person.name, pictureId: a.person.pictureId }));
  const moves = new Map(
    boards.map((b) => [
      b.stepId,
      { board: <MoveBoard key={b.stepId} board={b} attending={attendingPeople} candidates={candidates} />, summary: summaryOf(b) },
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
      <PageHeader title={event.title} back="/esemenyek" />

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

      <div className="mb-2 flex items-center gap-2">
        <SectionTitle icon={Clock} color="sky">Menetrend</SectionTitle>
        <form action={refreshRoutes} className="ml-auto">
          <input type="hidden" name="id" value={event.id} />
          <SubmitButton variant="outline">
            <RefreshCw /> Menetidők frissítése
          </SubmitButton>
        </form>
      </div>
      <p className="mb-2 text-xs text-muted-foreground">
        {event.routesComputedAt ? `Menetidők számolva: ${formatDateTime(event.routesComputedAt)}.` : "Menetidők még nincsenek számolva."}
        {event.routesNote && <span className="text-amber-800 dark:text-amber-400"> {event.routesNote}</span>}
      </p>
      <KeyTimes steps={timeline.steps} className="mb-3" />
      {timeline.preload && (
        <div className="mb-2 rounded-xl border border-dashed px-3 py-2.5 text-sm">
          <span className="font-medium capitalize">{formatDayLong(timeline.preload.start)}</span>
          <span className="ml-2 font-mono tabular-nums">{formatTime(timeline.preload.start)}–{formatTime(timeline.preload.end)}</span>
          <span className="ml-2">Előpakolás a próbateremben</span>
        </div>
      )}
      <Suspense fallback={runSheet(null)}>
        <WithWeather steps={timeline.steps} places={weatherPlaces(start, venue, settings)}>
          {runSheet}
        </WithWeather>
      </Suspense>

      <details className="mt-3 rounded-xl border">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-medium">
          <Plus className="size-4" /> Lépés hozzáadása
        </summary>
        <div className="border-t p-3">
          <ActionForm action={addStep} submitLabel="Hozzáadás">
            <input type="hidden" name="eventId" value={event.id} />
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Név" htmlFor="new-label">
                <Input id="new-label" name="label" placeholder="pl. Interjú" required />
              </Field>
              <Field label="Típus" htmlFor="new-kind">
                <NativeSelect id="new-kind" name="kind" defaultValue="custom">
                  {(["custom", "pack", "move", "soundcheck"] as const).map((k) => (
                    <option key={k} value={k}>{stepKindLabel[k]}</option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Időtartam (perc)" htmlFor="new-dur">
                <Input id="new-dur" name="durationMin" type="number" min={0} defaultValue={15} />
              </Field>
              <Field label="Melyik után?" htmlFor="new-after">
                <NativeSelect id="new-after" name="afterStepId">
                  {timeline.steps.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Utazásnál: honnan" htmlFor="new-from">
                <NativeSelect id="new-from" name="moveFrom" defaultValue="practice_room">
                  {movePlaces.map((p) => (
                    <option key={p} value={p}>{movePlaceLabel[p]}</option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Utazásnál: hova" htmlFor="new-to">
                <NativeSelect id="new-to" name="moveTo" defaultValue="venue">
                  {movePlaces.map((p) => (
                    <option key={p} value={p}>{movePlaceLabel[p]}</option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
          </ActionForm>
        </div>
      </details>

      <AttendeeList
        eventId={event.id}
        attendees={attendees}
        others={others}
        arrivalBufferMin={settings.arrivalBufferMin}
        meId={me.id}
        startLabel={boards.find((b) => b.moveType === "gather")?.toLabel ?? startLabel}
      />

      <GearList eventId={event.id} needs={needs} addable={allBundles.filter((b) => !neededIds.has(b.id))} templates={gearTemplates} hasGearMove={boards.some((b) => b.gear)} duplicates={needDuplicates} />


      {log.rows.length > 0 && (
        <section className="mt-6" data-testid="event-log">
          <SectionTitle icon={History} color="slate" className="mb-1">Legutóbbi változások</SectionTitle>
          <ul className="flex flex-col gap-0.5 text-sm">
            {log.rows.map(({ log: l, actor }) => (
              <li key={l.id}>
                <span className="text-muted-foreground tabular-nums">{formatDateTime(l.at)}</span>{" "}
                <span className="font-medium">{actor ?? "?"}</span>: {l.summary}
              </li>
            ))}
          </ul>
          {log.more && <Link href="/naplo?mi=esemenyek" className="text-sm underline">Teljes napló</Link>}
        </section>
      )}

      <details className="mt-6 rounded-xl border">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-medium">
          <Settings2 className="size-4" /> Esemény adatai
        </summary>
        <div className="border-t p-3">
          <AutoSaveForm action={updateEvent}>
            <input type="hidden" name="id" value={event.id} />
            <Field label="Név" htmlFor="title">
              <Input id="title" name="title" defaultValue={event.title} required />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Koncert kezdete" htmlFor="showStart">
                <DateTime24 id="showStart" name="showStart" defaultValue={toLocalInput(event.showStart)} required />
              </Field>
              <Field label="Helyszín" htmlFor="venueId">
                <NativeSelect id="venueId" name="venueId" defaultValue={event.venueId ?? ""}>
                  <option value="">–</option>
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>{v.name}</option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
            <fieldset className="flex flex-col gap-3 rounded-lg border p-3">
              <Field label="Parkolás helye" htmlFor="parking" hint="Google-címként, hogy térképen megnyíljon.">
                <AddressInput
                  id="parking"
                  prefix="parking"
                  defaultAddress={event.parkingAddress}
                  defaultLat={event.parkingLat}
                  defaultLng={event.parkingLng}
                  googleEnabled={hasGoogleKey()}
                  placeholder="Parkoló címe"
                />
              </Field>
              <Field
                label="Parkolási megjegyzés"
                htmlFor="parkingNotes"
                hint={venue?.parkingNotes ? `Üresen hagyva a helyszínét mutatjuk: „${venue.parkingNotes}”` : undefined}
              >
                <Textarea id="parkingNotes" name="parkingNotes" defaultValue={event.parkingNotes ?? ""} placeholder="pl. hátsó kapu, csengess a portán" />
              </Field>
            </fieldset>
            <Field label="A nap vége" htmlFor="endMode">
              <NativeSelect id="endMode" name="endMode" defaultValue={event.endMode}>
                <option value="return">{endModeLabel.return}</option>
                <option value="continue">{endModeLabel.continue}</option>
              </NativeSelect>
            </Field>
            <fieldset className="flex flex-col gap-3 rounded-lg border p-3">
              <Field label="Honnan indulunk?" htmlFor="startMode">
                <NativeSelect id="startMode" name="startMode" defaultValue={event.startMode}>
                  <option value="practice_room">{startModeLabel.practice_room}</option>
                  <option value="previous_event">{startModeLabel.previous_event}</option>
                  <option value="custom">{startModeLabel.custom}</option>
                </NativeSelect>
              </Field>
              <Field label="Előző esemény" htmlFor="previousEventId" hint="Ha az előző esemény helyszínéről indulunk. Annak a vége „tovább” lesz.">
                <NativeSelect id="previousEventId" name="previousEventId" defaultValue={event.previousEventId ?? ""}>
                  <option value="">–</option>
                  {earlier.map((e) => (
                    <option key={e.id} value={e.id}>{e.title} ({formatDateTime(e.showStart)})</option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Egyéni indulási cím" htmlFor="address" hint="Pl. a szállás. Csak „Egyéni cím” esetén számít.">
                <AddressInput
                  defaultAddress={event.startAddress}
                  defaultLat={event.startLat}
                  defaultLng={event.startLng}
                  googleEnabled={hasGoogleKey()}
                  placeholder="Szállás címe"
                />
              </Field>
              <p className="text-xs text-muted-foreground">Ha nem a próbateremből indulunk, a bepakolás kimarad: a cucc már az autókban van.</p>
            </fieldset>
            <fieldset className="flex flex-col gap-3 rounded-lg border p-3">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" name="preload" defaultChecked={event.preloadStart != null} className="size-4" />
                Bepakolás egy korábbi napon
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Mikor" htmlFor="preloadStart">
                  <DateTime24 id="preloadStart" name="preloadStart" defaultValue={toLocalInput(event.preloadStart)} />
                </Field>
                <Field label="Időtartam (perc)" htmlFor="preloadDurationMin">
                  <Input id="preloadDurationMin" name="preloadDurationMin" type="number" min={0} defaultValue={event.preloadDurationMin ?? 45} />
                </Field>
              </div>
              <p className="text-xs text-muted-foreground">Ilyenkor a koncert napján a bepakolás lépés kimarad.</p>
            </fieldset>
            <Field label="Megjegyzés" htmlFor="notes">
              <Textarea id="notes" name="notes" defaultValue={event.notes ?? ""} />
            </Field>
          </AutoSaveForm>
          <div className="mt-4 border-t pt-4">
            <DeleteButton action={deleteEvent} id={event.id} name={event.title} redirectTo="/esemenyek" />
          </div>
        </div>
      </details>
    </div>
  );
}
