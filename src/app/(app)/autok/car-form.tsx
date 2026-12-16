import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Car } from "@/db/schema";
import { ActionForm, Field, NativeSelect } from "@/components/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PictureInput } from "@/components/picture-input";
import { accentLabel, type AccentKey } from "@/lib/colors";
import { saveCar } from "./actions";

export async function CarForm({ car, defaultOwnerId }: { car?: Car; defaultOwnerId?: string }) {
  const members = await db
    .select({ id: schema.person.id, name: schema.person.name })
    .from(schema.person)
    .where(and(eq(schema.person.role, "member"), eq(schema.person.active, true)))
    .orderBy(asc(schema.person.name));

  return (
    <ActionForm action={saveCar}>
      {car && <input type="hidden" name="id" value={car.id} />}
      <PictureInput pictureId={car?.pictureId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Rendszám" htmlFor="plate">
          <Input id="plate" name="plate" defaultValue={car?.plate} required className="uppercase" placeholder="ABC-123" />
        </Field>
        <Field label="Tulajdonos" htmlFor="ownerId" hint="Alapból ő vezeti.">
          <NativeSelect id="ownerId" name="ownerId" defaultValue={car?.ownerId ?? defaultOwnerId} required>
            <option value="">–</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Típus" htmlFor="model">
          <Input id="model" name="model" defaultValue={car?.model ?? ""} placeholder="pl. Skoda Octavia kombi" />
        </Field>
        <Field label="Ülések száma (sofőrrel)" htmlFor="seats">
          <Input id="seats" name="seats" type="number" min={1} max={9} defaultValue={car?.seats ?? 5} required />
        </Field>
        <Field
          label="Csomagtartó (ülésnyi hely)"
          htmlFor="trunkSlots"
          hint="Hány ülésnyi cucc fér hátra, félülésenként (pl. 2,5). Egy ülésre 1 nagy, 2 közepes vagy 4 kicsi cucc fér, egy extra nagy másfél ülést foglal."
        >
          <Input id="trunkSlots" name="trunkSlots" type="number" inputMode="decimal" min={0} max={12} step={0.5} defaultValue={car?.trunkSlots ?? 2} required />
        </Field>
        <Field label="Szín a képernyőn" htmlFor="color" hint="Erről ismered fel az autót a beosztásban.">
          <NativeSelect id="color" name="color" defaultValue={car?.color ?? ""}>
            <option value="">Automatikus</option>
            {(Object.keys(accentLabel) as Exclude<AccentKey, "slate">[]).map((k) => (
              <option key={k} value={k}>{accentLabel[k]}</option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <Field label="Megjegyzés" htmlFor="notes">
        <Textarea id="notes" name="notes" defaultValue={car?.notes ?? ""} placeholder="pl. tetőbox, lehajtható hátsó ülés" />
      </Field>
    </ActionForm>
  );
}
