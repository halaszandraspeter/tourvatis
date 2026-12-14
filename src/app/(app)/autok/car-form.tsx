import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Car } from "@/db/schema";
import { ActionForm, Field, NativeSelect } from "@/components/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
      </div>
      <Field label="Megjegyzés" htmlFor="notes">
        <Textarea id="notes" name="notes" defaultValue={car?.notes ?? ""} placeholder="pl. tetőbox, lehajtható hátsó ülés" />
      </Field>
    </ActionForm>
  );
}
