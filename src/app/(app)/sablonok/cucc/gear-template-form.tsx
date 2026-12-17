import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import type { GearTemplate } from "@/db/schema";
import { ActionForm, Field } from "@/components/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveGearTemplate } from "./actions";
import { GearPicker } from "./gear-picker";

export async function GearTemplateForm({ template, selected = [], footer}: { footer?: React.ReactNode; template?: GearTemplate; selected?: string[] }) {
  const [gear, rows, people] = await Promise.all([
    db
      .select({
        id: schema.bundle.id,
        name: schema.bundle.name,
        kind: schema.bundle.kind,
        size: schema.bundle.size,
        pictureId: schema.bundle.pictureId,
        home: schema.bundle.home,
        homePersonId: schema.bundle.homePersonId,
        ownerId: schema.bundle.ownerId,
      })
      .from(schema.bundle)
      .orderBy(asc(schema.bundle.name)),
    db.select({ containerId: schema.bundleContent.containerId, itemId: schema.bundleContent.itemId }).from(schema.bundleContent),
    db.select({ id: schema.person.id, name: schema.person.name }).from(schema.person),
  ]);
  return (
    <ActionForm action={saveGearTemplate} footer={footer}>
      {template && <input type="hidden" name="id" value={template.id} />}
      <Field label="Név" htmlFor="name">
        <Input id="name" name="name" defaultValue={template?.name} required placeholder="pl. Teljes zenekar, Akusztik szett" />
      </Field>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Cuccok</legend>
        <GearPicker gear={gear} rows={rows} initial={selected} people={people} />
      </fieldset>
      <Field label="Megjegyzés" htmlFor="notes">
        <Textarea id="notes" name="notes" defaultValue={template?.notes ?? ""} />
      </Field>
    </ActionForm>
  );
}
