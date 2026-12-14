import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { arriveBy, personalTarget } from "./personal";
import { computeRoute, routingEnabled, type LatLng } from "./routes";
import { getSettings } from "./settings";
import { computeTimeline } from "./timeline";

const coords = (lat: number | null | undefined, lng: number | null | undefined): LatLng | null =>
  lat != null && lng != null ? { lat, lng } : null;

async function safe<T>(fn: () => Promise<T>): Promise<{ value: T | null; error?: string }> {
  try {
    return { value: await fn() };
  } catch (e) {
    console.error(e);
    return { value: null, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Recompute the event's drive times (practice room ⇄ venue) and every attendee's travel time,
 * and store them. Departure times come from the current timeline, so traffic is predicted
 * for the actual time of day. Called after edits and from the "refresh" button.
 */
export async function recomputeEvent(eventId: string, opts: { force?: boolean } = {}) {
  const [row] = await db
    .select({ event: schema.event, venue: schema.venue })
    .from(schema.event)
    .leftJoin(schema.venue, eq(schema.event.venueId, schema.venue.id))
    .where(eq(schema.event.id, eventId));
  if (!row) return;
  const { event, venue } = row;
  const [steps, settings, attendees] = await Promise.all([
    db.select().from(schema.eventStep).where(eq(schema.eventStep.eventId, eventId)).orderBy(asc(schema.eventStep.sort)),
    getSettings(),
    db
      .select({ ep: schema.eventPerson, person: schema.person })
      .from(schema.eventPerson)
      .innerJoin(schema.person, eq(schema.eventPerson.personId, schema.person.id))
      .where(and(eq(schema.eventPerson.eventId, eventId), eq(schema.eventPerson.attending, true))),
  ]);

  const practice = coords(settings.practiceRoomLat, settings.practiceRoomLng);
  const venuePos = coords(venue?.lat, venue?.lng);
  const notes: string[] = [];
  if (!routingEnabled()) notes.push("Nincs Google API kulcs, a menetidők a sablon becslései.");
  else {
    if (!practice) notes.push("A próbaterem címének nincs koordinátája (Beállítások).");
    if (!venue) notes.push("Nincs helyszín megadva.");
    else if (!venuePos) notes.push("A helyszín címének nincs koordinátája.");
  }

  // 1) Band drive times, departing when the current timeline says.
  const first = computeTimeline(event, steps, { out: event.driveOutMin, back: event.driveBackMin });
  const startOf = (kind: string) => first.steps.find((s) => s.kind === kind && s.skipReason === null)?.start ?? null;

  let driveOutMin: number | null = null;
  let driveBackMin: number | null = null;
  if (routingEnabled() && practice && venuePos) {
    const [out, back] = await Promise.all([
      safe(() => computeRoute({ origin: practice, destination: venuePos, mode: "DRIVE", departAt: startOf("drive_out") }, opts)),
      event.endMode === "return"
        ? safe(() => computeRoute({ origin: venuePos, destination: practice, mode: "DRIVE", departAt: startOf("drive_back") }, opts))
        : Promise.resolve({ value: null }),
    ]);
    driveOutMin = out.value?.minutes ?? null;
    driveBackMin = back.value?.minutes ?? null;
    if (out.error || ("error" in back && back.error)) notes.push(`Útvonal hiba: ${out.error ?? ("error" in back ? back.error : "")}`);
    else if (!out.value) notes.push("Nem található autós útvonal a helyszínre.");
  }

  await db
    .update(schema.event)
    .set({ driveOutMin, driveBackMin, routesComputedAt: new Date(), routesNote: notes.length ? notes.join(" ") : null })
    .where(eq(schema.event.id, eventId));

  // 2) Personal travel to the practice room (or straight to the venue), on the updated timeline.
  const timeline = computeTimeline(event, steps, { out: driveOutMin, back: driveBackMin });
  await Promise.all(
    attendees.map(async ({ ep, person }) => {
      const origin = coords(ep.originLat, ep.originLng) ?? coords(person.lat, person.lng);
      const mode = ep.travelMode ?? person.travelMode;
      const target = personalTarget(timeline.steps, ep.goesDirect);
      const destination = ep.goesDirect ? venuePos : practice;

      let travelMin: number | null = null;
      let travelNote: string | null = null;
      if (!routingEnabled()) travelNote = "Nincs Google API kulcs.";
      else if (!origin) travelNote = ep.originAddress ? "Az indulási címnek nincs koordinátája." : "Nincs lakcím koordinátával.";
      else if (!destination) travelNote = ep.goesDirect ? "A helyszínnek nincs koordinátája." : "A próbateremnek nincs koordinátája.";
      else if (!target) travelNote = "Nincs megfelelő lépés a menetrendben.";
      else {
        const by = arriveBy(target, settings.arrivalBufferMin);
        const guess = ep.travelMin ?? 30;
        const r = await safe(() =>
          computeRoute(
            {
              origin,
              destination,
              mode,
              arriveBy: mode === "TRANSIT" ? by : null,
              departAt: mode === "TRANSIT" ? null : new Date(by.getTime() - guess * 60_000),
            },
            opts,
          ),
        );
        travelMin = r.value?.minutes ?? null;
        if (r.error) travelNote = `Útvonal hiba: ${r.error}`;
        else if (!r.value) travelNote = "Nem található útvonal ezzel a közlekedési móddal.";
      }
      await db.update(schema.eventPerson).set({ travelMin, travelNote }).where(eq(schema.eventPerson.id, ep.id));
    }),
  );
}

/** Add all active members to an event (used on creation). */
export async function addDefaultAttendees(eventId: string) {
  const members = await db
    .select({ id: schema.person.id })
    .from(schema.person)
    .where(and(eq(schema.person.role, "member"), eq(schema.person.active, true)));
  if (members.length) {
    await db
      .insert(schema.eventPerson)
      .values(members.map((m) => ({ eventId, personId: m.id })))
      .onConflictDoNothing();
  }
}
