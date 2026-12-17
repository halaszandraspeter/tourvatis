import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Car } from "@/db/schema";
import { ActionForm, Field, NativeSelect } from "@/components/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PictureInput } from "@/components/picture-input";
import { saveCar } from "./actions";
import { accent } from "@/lib/colors";
import { cn } from "@/lib/utils";

const SEATS = [2, 3, 4, 5, 6, 7, 8, 9];
const TRUNK = Array.from({ length: 10 }, (_, i) => 1.5 + i / 2); // 1,5 … 6 in halves

export async function CarForm({ car, footer }: { footer?: React.ReactNode; car?: Car }) {
  const members = await db
    .select({ id: schema.person.id, name: schema.person.name })
    .from(schema.person)
    .where(and(eq(schema.person.role, "member"), eq(schema.person.active, true)))
    .orderBy(asc(schema.person.name));

  const owner = car ? (await db.select({ id: schema.person.id, color: schema.person.color }).from(schema.person).where(eq(schema.person.id, car.ownerId)))[0] : undefined;
  return (
    <ActionForm action={saveCar} footer={footer}>
      {car && <input type="hidden" name="id" value={car.id} />}
      {/* Without a photo the car shows its owner's colour, as everywhere else. */}
      <PictureInput pictureId={car?.pictureId} kind="car" placeholderClass={owner ? cn(accent(owner.id, owner.color).soft, accent(owner.id, owner.color).text, accent(owner.id, owner.color).border) : undefined} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Rendszám" htmlFor="plate" required>
          <Input id="plate" name="plate" defaultValue={car?.plate} required className="uppercase" placeholder="ABC-123" />
        </Field>
        <Field label="Tulajdonos" htmlFor="ownerId" required hint="Alapból ő vezeti, és az autó az ő színét kapja (Emberek).">
          {/* Starts empty ("Kié?"), which can't be picked back. */}
          <NativeSelect id="ownerId" name="ownerId" defaultValue={car?.ownerId ?? ""} required className="invalid:text-muted-foreground">
            <option value="" disabled hidden>
              Kié?
            </option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Típus" htmlFor="model">
          <Input id="model" name="model" defaultValue={car?.model ?? ""} placeholder="pl. Skoda Octavia kombi" />
        </Field>
        <Field label="Ülések száma (sofőrrel)" htmlFor="seats">
          <NativeSelect id="seats" name="seats" defaultValue={String(car?.seats ?? 5)} className="h-10">
            {SEATS.map((n) => (
              <option key={n} value={n}>{n} ülés</option>
            ))}
          </NativeSelect>
        </Field>
        <Field
          label="Csomagtartó"
          htmlFor="trunkSlots"
          hint="Hány ülésnyi cucc fér hátra. Egy ülésre 1 nagy, 2 közepes vagy 4 kicsi cucc fér, egy extra nagy másfél ülést foglal."
        >
          <NativeSelect id="trunkSlots" name="trunkSlots" defaultValue={String(car?.trunkSlots ?? 2)} className="h-10">
            {TRUNK.map((n) => (
              <option key={n} value={n}>{`${n.toLocaleString("hu-HU")} ülésnyi`}</option>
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
