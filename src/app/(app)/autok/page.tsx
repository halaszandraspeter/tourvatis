import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { EmptyState, ListRow, PageHeader } from "@/components/page-header";

export default async function CarsPage() {
  const cars = await db
    .select({ car: schema.car, owner: schema.person.name })
    .from(schema.car)
    .innerJoin(schema.person, eq(schema.car.ownerId, schema.person.id))
    .orderBy(asc(schema.person.name), asc(schema.car.plate));

  return (
    <>
      <PageHeader title="Autók" newHref="/autok/uj" />
      {cars.length === 0 ? (
        <EmptyState>Még nincs autó.</EmptyState>
      ) : (
        <div className="flex flex-col gap-2">
          {cars.map(({ car, owner }) => (
            <ListRow
              key={car.id}
              href={`/autok/${car.id}`}
              title={<span className="font-mono tracking-wide">{car.plate}</span>}
              meta={[owner, car.model, `${car.seats} ülés`].filter(Boolean).join(" · ")}
            />
          ))}
        </div>
      )}
    </>
  );
}
