import type { Person } from "@/db/schema";
import { AddressInput } from "@/components/address-input";
import { PictureInput } from "@/components/picture-input";
import { ActionForm, Field, NativeSelect } from "@/components/form";
import { ColorPicker } from "@/components/color-picker";
import { initials } from "@/components/avatar";
import { accent } from "@/lib/colors";

/** The same colours as the person's avatar in lists. */
const personPlaceholder = (p: { id: string; color: string | null }) => {
  const a = accent(p.id, p.color);
  return `${a.soft} ${a.text} ${a.ring}`;
};
import { Input } from "@/components/ui/input";
import { hasGoogleKey } from "@/lib/google";
import { roleLabel, roles, travelModeLabel, travelModes } from "@/lib/labels";
import { savePerson } from "./actions";

export function PersonForm({ person, footer}: { footer?: React.ReactNode; person?: Person }) {
  return (
    <ActionForm action={savePerson} footer={footer}>
      {person && <input type="hidden" name="id" value={person.id} />}
      <Field label="Név" htmlFor="name">
        <Input id="name" name="name" defaultValue={person?.name} required />
      </Field>
      <PictureInput pictureId={person?.pictureId} round kind="person" placeholderText={person ? initials(person.name) : undefined} placeholderClass={person ? personPlaceholder(person) : undefined} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Szerep" htmlFor="role" hint="Csak tagoknak lehet autója, és ők jelennek meg a „Ki vagy?” listában.">
          <NativeSelect id="role" name="role" defaultValue={person?.role ?? "member"}>
            {roles.map((r) => (
              <option key={r} value={r}>{roleLabel[r]}</option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Telefon" htmlFor="phone">
          <Input id="phone" name="phone" type="tel" defaultValue={person?.phone ?? ""} />
        </Field>
      </div>
      <Field label="Lakcím" htmlFor="address" hint="Ebből számoljuk az indulási időt és a felvételi pontot.">
        <AddressInput
          defaultAddress={person?.address}
          defaultLat={person?.lat}
          defaultLng={person?.lng}
          googleEnabled={hasGoogleKey()}
        />
      </Field>
      <Field label="Szokásos közlekedés a próbaterembe" htmlFor="travelMode" hint="Eseményenként felülírható.">
        <NativeSelect id="travelMode" name="travelMode" defaultValue={person?.travelMode ?? "DRIVE"}>
          {travelModes.map((m) => (
            <option key={m} value={m}>{travelModeLabel[m]}</option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Szín" htmlFor="color" hint="Erről ismered fel őt és az autóit a beosztásban.">
        <ColorPicker name="color" value={person?.color} />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={person?.active ?? true} className="size-4" />
        Aktív (új eseményeknél alapból jön)
      </label>
    </ActionForm>
  );
}
