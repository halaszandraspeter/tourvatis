import type { Person } from "@/db/schema";
import { PictureInput } from "@/components/picture-input";
import { ActionForm, Field } from "@/components/form";
import { ColorPicker } from "@/components/color-picker";
import { initials } from "@/components/avatar";
import { accent } from "@/lib/colors";

/** The same colours as the person's avatar in lists. */
const personPlaceholder = (p: { id: string; color: string | null }) => {
  const a = accent(p.id, p.color);
  return `${a.soft} ${a.text} ${a.ring}`;
};
import { Input } from "@/components/ui/input";
import { RoleFields } from "./role-fields";
import { hasGoogleKey } from "@/lib/google";
import { savePerson } from "./actions";

export function PersonForm({ person, footer}: { footer?: React.ReactNode; person?: Person }) {
  return (
    <ActionForm action={savePerson} footer={footer}>
      {person && <input type="hidden" name="id" value={person.id} />}
      <Field label="Név" htmlFor="name" required>
        <Input id="name" name="name" defaultValue={person?.name} required />
      </Field>
      <PictureInput pictureId={person?.pictureId} round kind="person" placeholderText={person ? initials(person.name) : undefined} placeholderClass={person ? personPlaceholder(person) : undefined} />
      <RoleFields
        role={person?.role ?? "member"}
        comesByDefault={person?.role === "crew" ? person.comesByDefault : false}
        phone={person?.phone ?? ""}
        address={person?.address ?? null}
        lat={person?.lat ?? null}
        lng={person?.lng ?? null}
        googleEnabled={hasGoogleKey()}
      />
      <Field label="Szín" htmlFor="color" hint="Erről ismered fel őt és az autóit a beosztásban.">
        <ColorPicker name="color" value={person?.color} />
      </Field>
    </ActionForm>
  );
}
