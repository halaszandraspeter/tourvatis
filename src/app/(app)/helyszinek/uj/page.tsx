import { PageHeader } from "@/components/page-header";
import { VenueForm } from "../venue-form";

export default function NewVenuePage() {
  return (
    <div className="max-w-xl">
      <PageHeader title="Új helyszín" back="/helyszinek" />
      <VenueForm />
    </div>
  );
}
