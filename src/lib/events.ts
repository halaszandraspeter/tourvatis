import "server-only";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { leaveAt, personalTarget } from "./personal";
import { getSettings } from "./settings";
import { computeTimeline } from "./timeline";

/** Event + venue + steps + computed timeline + attendees with their personal plan. */
export async function loadEvent(id: string) {
  const [row] = await db
    .select({ event: schema.event, venue: schema.venue })
    .from(schema.event)
    .leftJoin(schema.venue, eq(schema.event.venueId, schema.venue.id))
    .where(eq(schema.event.id, id));
  if (!row) return null;
  const [steps, attendeeRows, settings] = await Promise.all([
    db.select().from(schema.eventStep).where(eq(schema.eventStep.eventId, id)).orderBy(asc(schema.eventStep.sort)),
    db
      .select({ ep: schema.eventPerson, person: schema.person })
      .from(schema.eventPerson)
      .innerJoin(schema.person, eq(schema.eventPerson.personId, schema.person.id))
      .where(eq(schema.eventPerson.eventId, id))
      .orderBy(asc(schema.person.role), asc(schema.person.name)),
    getSettings(),
  ]);
  const timeline = computeTimeline(row.event, steps, { out: row.event.driveOutMin, back: row.event.driveBackMin });

  const attendees = attendeeRows.map(({ ep, person }) => {
    const target = ep.attending ? personalTarget(timeline.steps, ep.goesDirect) : null;
    return {
      ep,
      person,
      mode: ep.travelMode ?? person.travelMode,
      origin: ep.originAddress ?? person.address,
      target,
      leaveAt: target ? leaveAt(target, ep.travelMin, settings.arrivalBufferMin) : null,
    };
  });

  return { ...row, steps, timeline, attendees, settings };
}

export type LoadedEvent = NonNullable<Awaited<ReturnType<typeof loadEvent>>>;
export type Attendee = LoadedEvent["attendees"][number];

/** An event counts as upcoming until 12 hours after its show starts. */
export function upcomingCutoff() {
  return new Date(Date.now() - 12 * 3600_000);
}
