import { asc } from "drizzle-orm";
import { MapPin } from "lucide-react";
import { db, schema } from "@/db";
import { EmptyState, ListRow, PageHeader } from "@/components/page-header";

export default async function VenuesPage() {
  const venues = await db.select().from(schema.venue).orderBy(asc(schema.venue.name));
  return (
    <>
      <PageHeader title="Helyszínek" newHref="/helyszinek/uj" />
      {venues.length === 0 ? (
        <EmptyState>Még nincs helyszín.</EmptyState>
      ) : (
        <div className="flex flex-col gap-2">
          {venues.map((v) => (
            <ListRow
              key={v.id}
              href={`/helyszinek/${v.id}`}
              title={v.name}
              meta={v.address ?? "nincs cím"}
              right={v.lat != null ? <MapPin className="size-4 text-emerald-600" /> : null}
            />
          ))}
        </div>
      )}
    </>
  );
}
