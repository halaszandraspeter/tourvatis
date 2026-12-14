import { asc, count, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { EmptyState, ListRow, PageHeader } from "@/components/page-header";

export default async function BundlesPage() {
  const rows = await db
    .select({ bundle: schema.bundle, homePerson: schema.person.name, items: count(schema.bundleItem.id) })
    .from(schema.bundle)
    .leftJoin(schema.person, eq(schema.bundle.homePersonId, schema.person.id))
    .leftJoin(schema.bundleItem, eq(schema.bundleItem.bundleId, schema.bundle.id))
    .groupBy(schema.bundle.id, schema.person.name)
    .orderBy(asc(schema.bundle.name));

  return (
    <>
      <PageHeader title="Cuccok" newHref="/cuccok/uj" />
      {rows.length === 0 ? (
        <EmptyState>Még nincs cucc. Csoportosítsd a felszerelést pakolható egységekre (pl. „Basszusláda”, „Dob hardver”).</EmptyState>
      ) : (
        <div className="flex flex-col gap-2">
          {rows.map(({ bundle, homePerson, items }) => (
            <ListRow
              key={bundle.id}
              href={`/cuccok/${bundle.id}`}
              title={bundle.name}
              meta={[
                bundle.home === "practice_room" ? "Próbaterem" : `${homePerson ?? "?"} otthona`,
                `${items} tétel`,
              ].join(" · ")}
            />
          ))}
        </div>
      )}
    </>
  );
}
