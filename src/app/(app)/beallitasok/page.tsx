import { AddressInput } from "@/components/address-input";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { PageHeader } from "@/components/page-header";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { hasGoogleKey } from "@/lib/google";
import { getSettings } from "@/lib/settings";
import { logout } from "@/app/belepes/actions";
import { saveSettings } from "./actions";

export default async function SettingsPage() {
  const s = await getSettings();
  return (
    <div className="max-w-xl">
      <PageHeader title="Beállítások" />
      <ActionForm action={saveSettings}>
        <Field label="Próbaterem címe" htmlFor="address">
          <AddressInput
            defaultAddress={s.practiceRoomAddress}
            defaultLat={s.practiceRoomLat}
            defaultLng={s.practiceRoomLng}
            googleEnabled={hasGoogleKey()}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Gyülekezés hossza (perc)" htmlFor="gatherMin" hint="Ennyi idő a próbateremben a bepakolás előtt, minden eseményen.">
            <Input id="gatherMin" name="gatherMin" type="number" min={0} max={120} defaultValue={s.gatherMin} />
          </Field>
          <Field label="Érkezési ráhagyás (perc)" htmlFor="arrivalBufferMin" hint="Ennyivel a gyülekező előtt érj oda.">
            <Input id="arrivalBufferMin" name="arrivalBufferMin" type="number" min={0} max={120} defaultValue={s.arrivalBufferMin} />
          </Field>
          <Field label="Menetidő-ráhagyás (perc)" htmlFor="driveBufferMin" hint="Minden utazás menetidejéhez hozzáadjuk.">
            <Input id="driveBufferMin" name="driveBufferMin" type="number" min={0} max={120} defaultValue={s.driveBufferMin} />
          </Field>
        </div>
      </ActionForm>
      <Separator className="my-6" />
      <form action={logout}>
        <SubmitButton variant="outline">Kijelentkezés ezen az eszközön</SubmitButton>
      </form>
    </div>
  );
}
