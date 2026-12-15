import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import type { GearTemplate } from "@/db/schema";
import { ActionForm, Field } from "@/components/form";
import { Avatar } from "@/components/avatar";
import { SizeBadge } from "@/components/size-badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveGearTemplate } from "./actions";

export async function GearTemplateForm({ template, selected = [] }: { template?: GearTemplate; selected?: string[] }) {
  const bundles = await db
    .select({ id: schema.bundle.id, name: schema.bundle.name, size: schema.bundle.size, pictureId: schema.bundle.pictureId })
    .from(schema.bundle)
    .orderBy(asc(schema.bundle.name));
  const chosen = new Set(selected);
  return (
    <ActionForm action={saveGearTemplate}>
      {template && <input type="hidden" name="id" value={template.id} />}
      <Field label="Név" htmlFor="name">
        <Input id="name" name="name" defaultValue={template?.name} required placeholder="pl. Teljes zenekar, Akusztik szett" />
      </Field>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Cuccok</legend>
        {bundles.length === 0 ? (
          <p className="text-sm text-muted-foreground">Még nincs felvett cucc.</p>
        ) : (
          <div className="grid gap-1.5 sm:grid-cols-2">
            {bundles.map((b) => (
              <label key={b.id} className="flex items-center gap-2.5 rounded-lg border px-3 py-2 text-sm has-checked:border-amber-400 has-checked:bg-amber-50 dark:has-checked:border-amber-700 dark:has-checked:bg-amber-950/40">
                <input type="checkbox" name="bundleIds" value={b.id} defaultChecked={chosen.has(b.id)} className="size-4 accent-amber-600" />
                <Avatar kind="bundle" name={b.name} pictureId={b.pictureId} size="sm" />
                <span className="min-w-0 flex-1 truncate">{b.name}</span>
                <SizeBadge size={b.size} />
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <Field label="Megjegyzés" htmlFor="notes">
        <Textarea id="notes" name="notes" defaultValue={template?.notes ?? ""} />
      </Field>
    </ActionForm>
  );
}
