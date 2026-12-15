import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Bundle, BundleItem } from "@/db/schema";
import { ActionForm, Field, NativeSelect } from "@/components/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PictureInput } from "@/components/picture-input";
import { bundleSizeLabel, bundleSizes } from "@/lib/labels";
import { saveBundle } from "./actions";

export async function BundleForm({ bundle, items = [] }: { bundle?: Bundle; items?: BundleItem[] }) {
  const members = await db
    .select({ id: schema.person.id, name: schema.person.name })
    .from(schema.person)
    .where(and(eq(schema.person.role, "member"), eq(schema.person.active, true)))
    .orderBy(asc(schema.person.name));

  const home = bundle?.home === "person_home" && bundle.homePersonId ? `person:${bundle.homePersonId}` : "practice_room";

  return (
    <ActionForm action={saveBundle}>
      {bundle && <input type="hidden" name="id" value={bundle.id} />}
      <Field label="Név" htmlFor="name">
        <Input id="name" name="name" defaultValue={bundle?.name} required placeholder="pl. Dob hardver" />
      </Field>
      <PictureInput pictureId={bundle?.pictureId} />
      <Field
        label="Méret (opcionális)"
        htmlFor="size"
        hint="Ebből becsüljük, elfér-e a cucc az autóban: egy ülésnyi helyre 1 nagy, 2 közepes vagy 4 kicsi fér."
      >
        <NativeSelect id="size" name="size" defaultValue={bundle?.size ?? ""}>
          <option value="">– nincs megadva –</option>
          {bundleSizes.map((s) => (
            <option key={s} value={s}>{bundleSizeLabel[s]}</option>
          ))}
        </NativeSelect>
      </Field>
      <Field
        label="Hol lakik alapból?"
        htmlFor="home"
        hint="Ide kerül vissza a nap végén. Ha egy tag otthonában van, vele együtt utazik."
      >
        <NativeSelect id="home" name="home" defaultValue={home}>
          <option value="practice_room">Próbaterem</option>
          {members.map((m) => (
            <option key={m.id} value={`person:${m.id}`}>{m.name} otthona</option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Tartalom" htmlFor="items" hint="Soronként egy tétel. Csak tájékoztató lista.">
        <Textarea
          id="items"
          name="items"
          rows={6}
          defaultValue={items.map((i) => i.name).join("\n")}
          placeholder={"lábgép\nhi-hat állvány\n2× cintányérállvány"}
        />
      </Field>
      <Field label="Megjegyzés" htmlFor="notes">
        <Textarea id="notes" name="notes" defaultValue={bundle?.notes ?? ""} />
      </Field>
    </ActionForm>
  );
}
