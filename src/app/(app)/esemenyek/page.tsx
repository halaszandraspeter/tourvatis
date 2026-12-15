import { asc, desc, eq, gte, lt } from "drizzle-orm";
import { DateTile } from "@/components/date-tile";
import { db, schema } from "@/db";
import { EmptyState, ListRow, PageHeader } from "@/components/page-header";
import { upcomingCutoff } from "@/lib/events";
import { formatTime } from "@/lib/time";

export default async function EventsPage() {
  // An event counts as upcoming until 12 hours after the show starts.
  const cutoff = upcomingCutoff();
  const base = () =>
    db
      .select({ event: schema.event, venue: schema.venue.name })
      .from(schema.event)
      .leftJoin(schema.venue, eq(schema.event.venueId, schema.venue.id));
  const [upcoming, past] = await Promise.all([
    base().where(gte(schema.event.showStart, cutoff)).orderBy(asc(schema.event.showStart)),
    base().where(lt(schema.event.showStart, cutoff)).orderBy(desc(schema.event.showStart)).limit(30),
  ]);

  const row = ({ event, venue }: (typeof upcoming)[number], isPast = false) => (
    <ListRow
      key={event.id}
      href={`/esemenyek/${event.id}`}
      title={event.title}
      leading={<DateTile date={event.showStart} muted={isPast} />}
      meta={[
        `koncert ${formatTime(event.showStart)}`,
        venue,
        event.startMode === "previous_event" ? "↪ folytatás az előzőből" : null,
        event.endMode === "continue" ? "tovább megyünk →" : null,
      ]
        .filter(Boolean)
        .join(" · ")}
    />
  );

  return (
    <>
      <PageHeader title="Események" newHref="/esemenyek/uj" />
      {upcoming.length === 0 ? <EmptyState>Nincs közelgő esemény.</EmptyState> : <div className="flex flex-col gap-2">{upcoming.map((r) => row(r))}</div>}
      {past.length > 0 && (
        <>
          <h2 className="mt-8 mb-2 text-sm font-semibold text-muted-foreground">Korábbiak</h2>
          <div className="flex flex-col gap-2 opacity-70">{past.map((r) => row(r, true))}</div>
        </>
      )}
    </>
  );
}
