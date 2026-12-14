import { notFound } from "next/navigation";
import { isUuid } from "@/lib/form-data";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { DeleteForm } from "@/components/form";
import { PageHeader } from "@/components/page-header";
import { Separator } from "@/components/ui/separator";
import { deletePerson } from "../actions";
import { PersonForm } from "../person-form";

export default async function EditPersonPage({ params }: PageProps<"/emberek/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [person] = await db.select().from(schema.person).where(eq(schema.person.id, id));
  if (!person) notFound();
  return (
    <div className="max-w-xl">
      <PageHeader title={person.name} back="/emberek" />
      <PersonForm person={person} />
      <Separator className="my-6" />
      <DeleteForm action={deletePerson} id={person.id} confirmText={`Biztosan törlöd: ${person.name}?`} />
    </div>
  );
}
