import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { DeleteButton } from "@/components/confirm-actions";
import { PageHeader } from "@/components/page-header";
import { isUuid } from "@/lib/form-data";
import { deleteCar } from "../actions";
import { CarForm } from "../car-form";

export default async function EditCarPage({ params }: PageProps<"/autok/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [car] = await db.select().from(schema.car).where(eq(schema.car.id, id));
  if (!car) notFound();
  return (
    <div className="max-w-xl">
      <PageHeader title={car.plate} back="/autok" />
      <CarForm car={car} footer={<DeleteButton action={deleteCar} id={car.id} name={car.plate} redirectTo="/autok" />} />
    </div>
  );
}
