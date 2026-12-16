import { asc, eq } from "drizzle-orm";
import { Avatar } from "@/components/avatar";
import { loadCarColors } from "@/lib/car-colors";
import { ACCENTS } from "@/lib/colors";
import { cn } from "@/lib/utils";
import { SeatDots } from "@/components/seat-dots";
import { db, schema } from "@/db";
import { EmptyState, ListRow, PageHeader } from "@/components/page-header";

export default async function CarsPage() {
  const [cars, colors] = await Promise.all([db
    .select({ car: schema.car, owner: schema.person.name })
    .from(schema.car)
    .innerJoin(schema.person, eq(schema.car.ownerId, schema.person.id))
    .orderBy(asc(schema.person.name), asc(schema.car.plate)), loadCarColors()]);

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
              leading={<Avatar kind="car" name={car.plate} pictureId={car.pictureId} color={colors.get(car.id)} size="lg" className="rounded-lg" />}
              title={
                <span className={cn("rounded px-1.5 font-mono tracking-wide", ACCENTS[colors.get(car.id) ?? "slate"].soft, ACCENTS[colors.get(car.id) ?? "slate"].text)}>
                  {car.plate}
                </span>
              }
              meta={
                // Indented like the plate's text inside its coloured background.
                <span className="flex flex-col gap-1 pl-1.5">
                  <span className="truncate">{[owner, car.model].filter(Boolean).join(" · ")}</span>
                  <SeatDots seats={car.seats} trunk={car.trunkSlots} color={colors.get(car.id) ?? "slate"} />
                </span>
              }
            />
          ))}
        </div>
      )}
    </>
  );
}
