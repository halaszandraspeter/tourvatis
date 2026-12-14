import "server-only";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { computeTimeline } from "./timeline";

/** Event + venue + steps + computed timeline. */
export async function loadEvent(id: string) {
  const [row] = await db
    .select({ event: schema.event, venue: schema.venue })
    .from(schema.event)
    .leftJoin(schema.venue, eq(schema.event.venueId, schema.venue.id))
    .where(eq(schema.event.id, id));
  if (!row) return null;
  const steps = await db
    .select()
    .from(schema.eventStep)
    .where(eq(schema.eventStep.eventId, id))
    .orderBy(asc(schema.eventStep.sort));
  const timeline = computeTimeline(row.event, steps);
  return { ...row, steps, timeline };
}

/** An event counts as upcoming until 12 hours after its show starts. */
export function upcomingCutoff() {
  return new Date(Date.now() - 12 * 3600_000);
}
