import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { DeleteForm } from "@/components/form";
import { PageHeader } from "@/components/page-header";
import { Separator } from "@/components/ui/separator";
import { isUuid } from "@/lib/form-data";
import { getSettings } from "@/lib/settings";
import { deleteTemplate } from "../actions";
import { TemplateForm } from "../template-form";

export default async function EditTemplatePage({ params }: PageProps<"/sablonok/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [[template], steps, settings] = await Promise.all([
    db.select().from(schema.template).where(eq(schema.template.id, id)),
    db.select().from(schema.templateStep).where(eq(schema.templateStep.templateId, id)).orderBy(asc(schema.templateStep.sort)),
    getSettings(),
  ]);
  if (!template) notFound();
  return (
    <div className="max-w-2xl">
      <PageHeader title={template.name} back="/sablonok" />
      <p className="mb-4 text-sm text-muted-foreground">
        A változás csak az ezután létrehozott eseményekre hat, a meglévők saját másolatot használnak.
      </p>
      <TemplateForm
        template={template}
        gatherMin={settings.gatherMin}
        steps={steps.map(({ kind, label, durationMin, bufferMin, moveFrom, moveTo, cargo }) => ({ kind, label, durationMin, bufferMin, moveFrom, moveTo, cargo }))}
      />
      <Separator className="my-6" />
      <DeleteForm action={deleteTemplate} id={template.id} confirmText={`Biztosan törlöd: ${template.name}?`} />
    </div>
  );
}
