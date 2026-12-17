import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Bundle, GearKind } from "@/db/schema";
import { ActionForm, Field, NativeSelect } from "@/components/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PictureInput } from "@/components/picture-input";
import { bundleSizeLabel, bundleSizeSeats, bundleSizes } from "@/lib/labels";
import { Briefcase, Package, Users } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { ChoiceSheet } from "@/components/choice-sheet";
import { deleteBundle, saveBundle } from "./actions";
import { ConfirmOnSubmit, DeleteButton } from "@/components/confirm-actions";

export async function BundleForm({ bundle, kind: initialKind, contentCount = 0 }: { bundle?: Bundle; kind?: GearKind; contentCount?: number }) {
  const [members, people] = await Promise.all([
    db
      .select({ id: schema.person.id, name: schema.person.name })
      .from(schema.person)
      .where(and(eq(schema.person.role, "member"), eq(schema.person.active, true)))
      .orderBy(asc(schema.person.name)),
    db
      .select({ id: schema.person.id, name: schema.person.name, role: schema.person.role, pictureId: schema.person.pictureId, color: schema.person.color })
      .from(schema.person)
      .where(eq(schema.person.active, true))
      .orderBy(asc(schema.person.role), asc(schema.person.name)),
  ]);

  const kind = bundle?.kind ?? initialKind ?? "item";
  const home = bundle?.home === "person_home" && bundle.homePersonId ? `person:${bundle.homePersonId}` : "practice_room";

  return (
    <ActionForm action={saveBundle} footer={bundle ? <DeleteButton action={deleteBundle} id={bundle.id} name={bundle.name} redirectTo="/cuccok" /> : undefined}>
      {bundle && <input type="hidden" name="id" value={bundle.id} />}
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Típus</legend>
        <div className="grid grid-cols-2 gap-2">
          {([
            ["item", Package, "Tárgy", "Egy dolog: gitár, láb, kábeldob."],
            ["container", Briefcase, "Csomag", "Tok, táska, láda, amibe tárgyak kerülnek."],
          ] as const).map(([value, Icon, label, hint]) => (
            <label
              key={value}
              className="flex cursor-pointer flex-col gap-1 rounded-xl border p-3 text-sm has-checked:border-amber-500 has-checked:bg-amber-50 dark:has-checked:border-amber-600 dark:has-checked:bg-amber-950/40"
            >
              <span className="flex items-center gap-2 font-medium">
                <input type="radio" name="kind" value={value} defaultChecked={kind === value} className="size-4 accent-amber-600" />
                <Icon className="size-4 text-amber-600 dark:text-amber-400" aria-hidden /> {label}
              </span>
              <span className="text-xs text-muted-foreground">{hint}</span>
            </label>
          ))}
        </div>
        {bundle?.kind === "container" && contentCount > 0 && (
          <ConfirmOnSubmit
            field="kind"
            value="item"
            title="Tárggyá alakítod?"
            confirmLabel="Igen, tárgy lesz"
            testId="kind-confirm"
          >
            <p>
              A(z) <strong>{bundle.name}</strong> most {contentCount} tárgyat tartalmaz. Ha tárggyá alakítod, ezek
              kikerülnek belőle, és ezután külön, önálló tárgyként szerepelnek.
            </p>
            <p className="mt-2 text-muted-foreground">Maguk a tárgyak megmaradnak, csak már nem lesznek ebben a csomagban.</p>
          </ConfirmOnSubmit>
        )}
      </fieldset>
      <Field label="Név" htmlFor="name" required>
        <Input id="name" name="name" defaultValue={bundle?.name} required placeholder={kind === "container" ? "pl. Dob hardver tok" : "pl. Lábgép"} />
      </Field>
      <PictureInput pictureId={bundle?.pictureId} kind={kind} />
      <Field
        label="Méret"
        htmlFor="size"
        hint="Ebből becsüljük, elfér-e a cucc az autóban. Egy csomagnál csak a csomag mérete számít, a benne lévőké nem."
      >
        <NativeSelect id="size" name="size" defaultValue={bundle?.size ?? ""}>
          <option value="">– nincs megadva –</option>
          {bundleSizes.map((s) => (
            <option key={s} value={s}>{bundleSizeLabel[s]} ({bundleSizeSeats[s]})</option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Kié?" htmlFor="ownerId" hint="Közös: a zenekaré, bárki viheti.">
        <ChoiceSheet
          name="ownerId"
          id="ownerId"
          title="Kié ez a cucc?"
          testId="owner"
          defaultValue={bundle?.ownerId ?? "kozos"}
          choices={[
            {
              value: "kozos",
              label: "Közös",
              sub: "mindenkié",
              icon: (
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                  <Users className="size-5" aria-hidden />
                </span>
              ),
            },
            ...people.map((p) => ({
              value: p.id,
              label: p.name,
              sub: p.role === "crew" ? "stáb / vendég" : null,
              icon: <Avatar name={p.name} seed={p.id} pictureId={p.pictureId} color={p.color} size="md" />,
            })),
          ]}
        />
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
      <Field label="Megjegyzés" htmlFor="notes">
        <Textarea id="notes" name="notes" defaultValue={bundle?.notes ?? ""} />
      </Field>
    </ActionForm>
  );
}
