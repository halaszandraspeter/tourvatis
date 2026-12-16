import { PageHeader } from "@/components/page-header";
import { VenueForm } from "../venue-form";

export default async function NewVenuePage({ searchParams }: PageProps<"/helyszinek/uj">) {
  const { next } = await searchParams;
  const fromEvent = next === "/esemenyek/uj";
  return (
    <div className="max-w-xl">
      <PageHeader title="Új helyszín" back={fromEvent ? "/esemenyek/uj" : "/helyszinek"} />
      <VenueForm footer={fromEvent ? <input type="hidden" name="next" value="/esemenyek/uj" /> : undefined} />
    </div>
  );
}
