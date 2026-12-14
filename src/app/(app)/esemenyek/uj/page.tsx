import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { ActionForm, Field, NativeSelect } from "@/components/form";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Input } from "@/components/ui/input";
import { createEvent } from "../actions";

export default async function NewEventPage() {
  const [templates, venues] = await Promise.all([
    db.select({ id: schema.template.id, name: schema.template.name }).from(schema.template).orderBy(asc(schema.template.name)),
    db.select({ id: schema.venue.id, name: schema.venue.name }).from(schema.venue).orderBy(asc(schema.venue.name)),
  ]);

  return (
    <div className="max-w-xl">
      <PageHeader title="Új esemény" back="/esemenyek" />
      {templates.length === 0 ? (
        <EmptyState>
          Előbb kell egy <Link href="/sablonok/uj" className="underline">sablon</Link>: abból számoljuk a nap menetrendjét.
        </EmptyState>
      ) : (
        <ActionForm action={createEvent} submitLabel="Létrehozás">
          <Field label="Helyszín" htmlFor="venueId" hint={<Link href="/helyszinek/uj" className="underline">Új helyszín felvétele</Link>}>
            <NativeSelect id="venueId" name="venueId" defaultValue="">
              <option value="">– még nincs –</option>
              {venues.map((v) => (
                <option key={v.id} value={v.id}>{v.name}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Koncert kezdete" htmlFor="showStart" hint="Ehhez igazodik az egész nap.">
            <Input id="showStart" name="showStart" type="datetime-local" required />
          </Field>
          <Field label="Sablon" htmlFor="templateId">
            <NativeSelect id="templateId" name="templateId" defaultValue={templates[0].id}>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Név (opcionális)" htmlFor="title" hint="Alapból a helyszín neve.">
            <Input id="title" name="title" placeholder="pl. Csendháborítás fesztivál" />
          </Field>
        </ActionForm>
      )}
    </div>
  );
}
