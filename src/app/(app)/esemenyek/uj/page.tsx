import Link from "next/link";
import { asc, desc, gt } from "drizzle-orm";
import { db, schema } from "@/db";
import { ActionForm, Field, NativeSelect } from "@/components/form";
import { PageHeader } from "@/components/page-header";
import { Input } from "@/components/ui/input";
import { DateTime24 } from "@/components/datetime24";
import { daysAgo, formatDateTime, toLocalInput } from "@/lib/time";
import { createEvent } from "../actions";
import { ChoiceSheet } from "@/components/choice-sheet";
import { LayoutList, Package } from "lucide-react";
import { shortAddress } from "@/lib/labels";
import { VenuePicker } from "./venue-picker";

export default async function NewEventPage({ searchParams }: PageProps<"/esemenyek/uj">) {
  const { from, venue } = await searchParams;
  const since = daysAgo(30);
  const [templates, gearTemplates, venues, recent] = await Promise.all([
    db.select({ id: schema.template.id, name: schema.template.name }).from(schema.template).orderBy(asc(schema.template.name)),
    db.select({ id: schema.gearTemplate.id, name: schema.gearTemplate.name }).from(schema.gearTemplate).orderBy(asc(schema.gearTemplate.name)),
    db.select({ id: schema.venue.id, name: schema.venue.name, address: schema.venue.address }).from(schema.venue).orderBy(asc(schema.venue.name)),
    db
      .select({ id: schema.event.id, title: schema.event.title, showStart: schema.event.showStart })
      .from(schema.event)
      .where(gt(schema.event.showStart, since))
      .orderBy(desc(schema.event.showStart))
      .limit(30),
  ]);
  const prev = recent.find((e) => e.id === from);
  // Next day, same time, as a starting suggestion for a follow-up gig.
  const suggested = prev ? toLocalInput(new Date(prev.showStart.getTime() + 86400_000)) : undefined;

  return (
    <div className="max-w-xl">
      <PageHeader title="Új esemény" back="/esemenyek" />
      {/* Létrehozás stays muted until there is a venue and a date and time. */}
      {(
        <ActionForm
          action={createEvent}
          submitLabel="Létrehozás"
          className="[&:has(fieldset:disabled,[data-datetime-empty])_button[type=submit]]:pointer-events-none [&:has(fieldset:disabled,[data-datetime-empty])_button[type=submit]]:opacity-40"
        >
          <label htmlFor="venueId" className="-mb-2 text-sm font-medium">
            Helyszín
          </label>
          <VenuePicker
            venues={venues.map((v) => ({ id: v.id, name: v.name, sub: v.address ? shortAddress(v.address) : null }))}
            defaultValue={typeof venue === "string" && venues.some((v) => v.id === venue) ? venue : ""}
          >
          <Field label="Koncert kezdete" htmlFor="showStart" hint="Ehhez igazodik az egész nap.">
            <DateTime24 id="showStart" name="showStart" defaultValue={suggested} required />
          </Field>
          <Field
            label="Menetrend sablon (opcionális)"
            htmlFor="templateId"
            hint={
              templates.length ? "Ebből számoljuk a nap lépéseit a koncert kezdetéhez képest." : (
                <>Még nincs menetrend sablon: <Link href="/sablonok/uj" className="underline">készíts egyet</Link>, vagy a lépéseket az eseménynél add hozzá.</>
              )
            }
          >
            <ChoiceSheet
              name="templateId"
              id="templateId"
              title="Menetrend sablon"
              testId="template"
              defaultValue={templates[0]?.id ?? ""}
              choices={[
                { value: "", label: "Nincs (csak a koncert)", icon: <LayoutList className="size-5 shrink-0 text-muted-foreground" aria-hidden /> },
                ...templates.map((t) => ({ value: t.id, label: t.name, icon: <LayoutList className="size-5 shrink-0 text-primary" aria-hidden /> })),
              ]}
            />
          </Field>
          <Field
            label="Cucc sablon (opcionális)"
            htmlFor="gearTemplateId"
            hint={
              gearTemplates.length ? "Ezek a cuccok kellenek; a beosztásnál csak ezeket kéri. Később módosítható." : (
                <>Még nincs cucc sablon: <Link href="/sablonok/cucc/uj" className="underline">készíts egyet</Link>. Nélküle minden cucc megjelenik.</>
              )
            }
          >
            <ChoiceSheet
              name="gearTemplateId"
              id="gearTemplateId"
              title="Cucc sablon"
              testId="gear-template"
              defaultValue={gearTemplates[0]?.id ?? ""}
              choices={[
                { value: "", label: "Nincs (minden cucc)", icon: <Package className="size-5 shrink-0 text-muted-foreground" aria-hidden /> },
                ...gearTemplates.map((t) => ({ value: t.id, label: t.name, icon: <Package className="size-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden /> })),
              ]}
            />
          </Field>
          {recent.length > 0 && (
            <Field
              label="Folytatás egy előző koncertről (opcionális)"
              htmlFor="previousEventId"
              hint="Az előző helyszínről indulunk, az emberek, autók és cuccok onnan jönnek. Az előző esemény vége „tovább” lesz."
            >
              <NativeSelect id="previousEventId" name="previousEventId" defaultValue={prev?.id ?? ""}>
                <option value="">– nem, a próbateremből indulunk –</option>
                {recent.map((e) => (
                  <option key={e.id} value={e.id}>{e.title} ({formatDateTime(e.showStart)})</option>
                ))}
              </NativeSelect>
            </Field>
          )}
          <Field label="Név (opcionális)" htmlFor="title" hint="Alapból a helyszín neve.">
            <Input id="title" name="title" placeholder="pl. Csendháborítás fesztivál" />
          </Field>
          </VenuePicker>
        </ActionForm>
      )}
    </div>
  );
}
