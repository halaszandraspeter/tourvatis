import Link from "next/link";
import { asc, gte } from "drizzle-orm";
import { CalendarDays, Map as MapIcon, MapPin, ParkingCircle, Phone, User } from "lucide-react";
import { db, schema } from "@/db";
import { EmptyState, PageHeader } from "@/components/page-header";
import { mapsLink } from "@/lib/google";
import { shortAddress } from "@/lib/labels";
import { formatDayShort } from "@/lib/time";
import { cn } from "@/lib/utils";

const ACTION =
  "flex h-12 flex-1 items-center justify-center gap-2 text-sm font-medium transition-colors hover:bg-muted active:bg-muted";

export default async function VenuesPage() {
  const [venues, upcoming] = await Promise.all([
    db.select().from(schema.venue).orderBy(asc(schema.venue.name)),
    db
      .select({ venueId: schema.event.venueId, showStart: schema.event.showStart })
      .from(schema.event)
      .where(gte(schema.event.showStart, new Date()))
      .orderBy(asc(schema.event.showStart)),
  ]);
  const nextGig = new Map<string, Date>();
  for (const e of upcoming) if (e.venueId && !nextGig.has(e.venueId)) nextGig.set(e.venueId, e.showStart);

  return (
    <>
      <PageHeader title="Helyszínek" newHref="/helyszinek/uj" />
      {venues.length === 0 ? (
        <EmptyState>Még nincs helyszín.</EmptyState>
      ) : (
        <div className="flex flex-col gap-3">
          {venues.map((v) => {
            const next = nextGig.get(v.id);
            return (
              <div key={v.id} data-venue={v.name} className="overflow-hidden rounded-xl border bg-card shadow-sm dark:border-white/10">
                <Link href={`/helyszinek/${v.id}`} className="flex flex-col gap-1 px-4 py-3 hover:bg-muted/40">
                  <span className="flex items-start gap-2">
                    <span className="min-w-0 flex-1 truncate text-base font-semibold">{v.name}</span>
                    {next && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-violet-500/15 px-2 py-0.5 text-xs font-medium text-violet-700 dark:text-violet-300">
                        <CalendarDays className="size-3.5" aria-hidden /> {formatDayShort(next)}
                      </span>
                    )}
                  </span>
                  <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <MapPin className={cn("size-3.5 shrink-0", v.lat != null ? "text-emerald-600" : "")} aria-hidden />
                    <span className="truncate">{v.address ? shortAddress(v.address) : "nincs cím"}</span>
                  </span>
                  {v.contactName && (
                    <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                      <User className="size-3.5 shrink-0" aria-hidden />
                      <span className="truncate">{v.contactName}</span>
                    </span>
                  )}
                  {v.parkingNotes && (
                    <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                      <ParkingCircle className="size-3.5 shrink-0" aria-hidden />
                      <span className="truncate">{v.parkingNotes}</span>
                    </span>
                  )}
                </Link>
                {(v.address || v.contactPhone) && (
                  <div className="flex divide-x border-t">
                    {v.address && (
                      <a href={mapsLink(v)} target="_blank" rel="noreferrer" className={cn(ACTION, "text-sky-700 dark:text-sky-300")} data-testid="venue-map">
                        <MapIcon className="size-4" aria-hidden /> Térkép
                      </a>
                    )}
                    {v.contactPhone && (
                      <a href={`tel:${v.contactPhone}`} className={cn(ACTION, "text-emerald-700 dark:text-emerald-300")} data-testid="venue-call">
                        <Phone className="size-4" aria-hidden /> Hívás
                      </a>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
