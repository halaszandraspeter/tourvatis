import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { DeleteButton } from "@/components/confirm-actions";
import { PageHeader } from "@/components/page-header";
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
      footer={<DeleteButton action={deleteTemplate} id={template.id} name={template.name} redirectTo="/sablonok" />} />
    </div>
  );
}
