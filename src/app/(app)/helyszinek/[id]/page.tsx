import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { ExternalLink, Phone } from "lucide-react";
import { db, schema } from "@/db";
import { DeleteButton } from "@/components/confirm-actions";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { isUuid } from "@/lib/form-data";
import { mapsLink } from "@/lib/google";
import { deleteVenue } from "../actions";
import { VenueForm } from "../venue-form";

export default async function EditVenuePage({ params }: PageProps<"/helyszinek/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [venue] = await db.select().from(schema.venue).where(eq(schema.venue.id, id));
  if (!venue) notFound();
  return (
    <div className="max-w-xl">
      <PageHeader title={venue.name} back="/helyszinek">
        {venue.address && (
          <Link href={mapsLink(venue)} target="_blank" className={buttonVariants({ variant: "outline", size: "lg" })}>
            <ExternalLink /> Térkép
          </Link>
        )}
        {venue.contactPhone && (
          <Link href={`tel:${venue.contactPhone}`} className={buttonVariants({ variant: "outline", size: "lg" })}>
            <Phone /> Hívás
          </Link>
        )}
      </PageHeader>
      <VenueForm venue={venue} footer={<DeleteButton action={deleteVenue} id={venue.id} name={venue.name} redirectTo="/helyszinek" />} />
    </div>
  );
}
