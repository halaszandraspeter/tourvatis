import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { DeleteButton } from "@/components/confirm-actions";
import { PageHeader } from "@/components/page-header";
import { isUuid } from "@/lib/form-data";
import { deleteVenue } from "../actions";
import { VenueForm } from "../venue-form";

export default async function EditVenuePage({ params }: PageProps<"/helyszinek/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [venue] = await db.select().from(schema.venue).where(eq(schema.venue.id, id));
  if (!venue) notFound();
  return (
    <div className="max-w-xl">
      <PageHeader title={venue.name} back="/helyszinek" />
      <VenueForm venue={venue} footer={<DeleteButton action={deleteVenue} id={venue.id} name={venue.name} redirectTo="/helyszinek" />} />
    </div>
  );
}
