import type { Venue } from "@/db/schema";
import { AddressInput } from "@/components/address-input";
import { ActionForm, Field } from "@/components/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { hasGoogleKey } from "@/lib/google";
import { saveVenue } from "./actions";

export function VenueForm({ venue, footer}: { footer?: React.ReactNode; venue?: Venue }) {
  return (
    <ActionForm action={saveVenue} footer={footer}>
      {venue && <input type="hidden" name="id" value={venue.id} />}
      <Field label="Név" htmlFor="name" required>
        <Input id="name" name="name" defaultValue={venue?.name} required placeholder="pl. Grizzly Music Pub" />
      </Field>
      <Field label="Cím" htmlFor="address" required hint="Ide számoljuk a menetidőt.">
        <AddressInput defaultAddress={venue?.address} defaultLat={venue?.lat} defaultLng={venue?.lng} googleEnabled={hasGoogleKey()} required />
      </Field>
      <Field label="Parkolás" htmlFor="parkingNotes">
        <Textarea id="parkingNotes" name="parkingNotes" defaultValue={venue?.parkingNotes ?? ""} placeholder="pl. hátsó udvar, kapukód 1234; utána a szemközti parkolóba" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kapcsolattartó" htmlFor="contactName">
          <Input id="contactName" name="contactName" defaultValue={venue?.contactName ?? ""} />
        </Field>
        <Field label="Telefon" htmlFor="contactPhone">
          <Input id="contactPhone" name="contactPhone" type="tel" defaultValue={venue?.contactPhone ?? ""} />
        </Field>
      </div>
      <Field label="Megjegyzés" htmlFor="notes">
        <Textarea id="notes" name="notes" defaultValue={venue?.notes ?? ""} placeholder="pl. rakodóajtó hátul, csöngetni kell" />
      </Field>
    </ActionForm>
  );
}
