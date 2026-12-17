import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { DeleteButton } from "@/components/confirm-actions";
import { isUuid } from "@/lib/form-data";
import { deleteGearTemplate } from "../actions";
import { GearTemplateForm } from "../gear-template-form";

export default async function EditGearTemplatePage({ params }: PageProps<"/sablonok/cucc/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [[template], rows] = await Promise.all([
    db.select().from(schema.gearTemplate).where(eq(schema.gearTemplate.id, id)),
    db.select({ bundleId: schema.gearTemplateBundle.bundleId }).from(schema.gearTemplateBundle).where(eq(schema.gearTemplateBundle.templateId, id)),
  ]);
  if (!template) notFound();
  return (
    <div className="max-w-2xl">
      <GearTemplateForm
        template={template}
        note="A változás csak az ezután létrehozott eseményekre hat, a meglévők saját listát használnak." selected={rows.map((r) => r.bundleId)} footer={<DeleteButton action={deleteGearTemplate} id={template.id} name={template.name} redirectTo="/sablonok" />} />
    </div>
  );
}
