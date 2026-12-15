import { Bike, Car, Footprints, TramFront, UserPlus } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { ACCENTS, type AccentKey } from "@/lib/colors";
import { Users } from "lucide-react";
import { SectionTitle } from "@/components/section-title";
import type { Person } from "@/db/schema";
import { AddressInput } from "@/components/address-input";
import { ActionForm, Field, NativeSelect } from "@/components/form";
import { Button } from "@/components/ui/button";
import type { Attendee } from "@/lib/events";
import { hasGoogleKey } from "@/lib/google";
import { roleLabel, travelModeLabel, travelModes, type TravelMode } from "@/lib/labels";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { addAttendee, updateAttendee } from "../actions";

export const modeIcon: Record<TravelMode, typeof Car> = { DRIVE: Car, TRANSIT: TramFront, BICYCLE: Bike, WALK: Footprints };

export function AttendeeList({
  eventId,
  attendees,
  others,
  arrivalBufferMin,
  meId,
  startLabel = "próbaterem",
}: {
  eventId: string;
  attendees: Attendee[];
  others: Pick<Person, "id" | "name" | "role">[];
  arrivalBufferMin: number;
  meId: string;
  startLabel?: string;
}) {
  const google = hasGoogleKey();
  return (
    <section className="mt-6">
      <SectionTitle icon={Users} color="indigo" className="mb-1">Ki mikor induljon</SectionTitle>
      <p className="mb-2 text-xs text-muted-foreground">
        Saját úton: indulás = érkezés − menetidő − {arrivalBufferMin} perc ráhagyás. Sofőrök és felvett utasok ideje az autóból jön.
      </p>
      <ul className="flex flex-col gap-1.5">
        {attendees.map((a) => {
          const Icon = modeIcon[a.mode];
          const place = a.target?.place === "venue" ? "helyszín" : startLabel;
          return (
            <li key={a.ep.id}>
              <details className={cn("rounded-xl border open:bg-muted/30", a.person.id === meId && "border-primary")}>
                <summary className={cn("flex cursor-pointer list-none items-center gap-3 px-3 py-2.5", !a.ep.attending && "text-muted-foreground")}>
                  <span className="w-12 shrink-0 font-mono tabular-nums">
                    {a.ep.attending ? (a.leaveAt ? formatTime(a.leaveAt) : "?") : "–"}
                  </span>
                  <Avatar name={a.person.name} seed={a.person.id} pictureId={a.person.pictureId} size="sm" className={cn(!a.ep.attending && "opacity-50 grayscale")} />
                  <span className={cn("min-w-0 flex-1", !a.ep.attending && "line-through")}>
                    {a.person.name}
                    {a.person.role === "crew" && <span className="ml-1 text-xs text-muted-foreground">({roleLabel.crew})</span>}
                  </span>
                  {a.ep.attending && (
                    <span className="flex shrink-0 items-center gap-1 text-sm text-muted-foreground">
                      {a.plan.kind === "driver" ? (
                        <><Car className="size-4" /> vezet · <Plate car={a.car} /></>
                      ) : a.plan.kind === "pickup" ? (
                        <><Car className="size-4" /> felveszik · <Plate car={a.car} /></>
                      ) : (
                        <><Icon className="size-4" /> {a.ep.travelMin != null ? `${a.ep.travelMin} p → ${place}` : place}</>
                      )}
                    </span>
                  )}
                  {!a.ep.attending && <span className="text-sm">nem jön</span>}
                </summary>
                {a.ep.attending && a.plan.kind === "driver" && (
                  <p className="px-3 pb-2 text-sm text-muted-foreground">
                    Vezeti: {a.car?.plate}. Indulás {a.leaveAt ? formatTime(a.leaveAt) : "?"} ({a.origin ?? "?"}), a felvételekkel együtt
                    {a.ep.goesDirect ? " egyenesen a helyszínre." : startLabel === "próbaterem" ? " a próbaterembe." : ` ide: ${startLabel}.`}
                  </p>
                )}
                {a.ep.attending && a.plan.kind === "pickup" && (
                  <p className="px-3 pb-2 text-sm text-muted-foreground">
                    {a.leaveAt
                      ? `Legyen kész ${formatTime(a.leaveAt)}-kor`
                      : (a.ep.originLat ?? a.person.lat) == null
                        ? "Felvételi idő nem számolható: a címnek nincs koordinátája (válaszd ki a javaslatok közül)"
                        : "Felvételi idő még nincs számolva"} ({a.origin ?? "?"}): {a.car?.driverName ?? "?"} veszi fel ({a.car?.plate}).
                  </p>
                )}
                {a.ep.attending && (a.plan.kind === "self" || a.plan.kind === "passenger") && (
                  <p className="px-3 pb-2 text-sm text-muted-foreground">
                    {a.plan.kind === "passenger" && `Utas: ${a.car?.plate} (${startLabel === "próbaterem" ? "a próbateremtől" : startLabel}). `}
                    {a.leaveAt
                      ? `Indulás ${formatTime(a.leaveAt)} · ${a.origin ?? "?"} → ${place}, érkezés ${formatTime(new Date(a.target!.at.getTime() - arrivalBufferMin * 60_000))} (${a.target!.stepLabel}: ${formatTime(a.target!.at)})`
                      : (a.ep.travelNote ?? "Még nincs számolt menetidő.")}
                  </p>
                )}
                <div className="border-t px-3 py-3">
                  <ActionForm action={updateAttendee}>
                    <input type="hidden" name="id" value={a.ep.id} />
                    <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                      <label className="flex items-center gap-2">
                        <input type="checkbox" name="attending" defaultChecked={a.ep.attending} className="size-4" /> Jön
                      </label>
                      <label className="flex items-center gap-2">
                        <input type="checkbox" name="goesDirect" defaultChecked={a.ep.goesDirect} className="size-4" /> Egyenesen a helyszínre megy
                      </label>
                    </div>
                    <Field label="Közlekedés ezen a napon" htmlFor={`mode-${a.ep.id}`}>
                      <NativeSelect id={`mode-${a.ep.id}`} name="travelMode" defaultValue={a.ep.travelMode ?? ""}>
                        <option value="">Szokásos ({travelModeLabel[a.person.travelMode]})</option>
                        {travelModes.map((m) => (
                          <option key={m} value={m}>{travelModeLabel[m]}</option>
                        ))}
                      </NativeSelect>
                    </Field>
                    <Field label="Honnan indul" htmlFor={`origin-${a.ep.id}`} hint={`Üresen hagyva: lakcím (${a.person.address ?? "nincs megadva"}).`}>
                      <AddressInput
                        id={`origin-${a.ep.id}`}
                        defaultAddress={a.ep.originAddress}
                        defaultLat={a.ep.originLat}
                        defaultLng={a.ep.originLng}
                        googleEnabled={google}
                        placeholder="Otthonról"
                      />
                    </Field>
                  </ActionForm>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      {others.length > 0 && (
        <form action={addAttendee} className="mt-2 flex gap-2">
          <input type="hidden" name="eventId" value={eventId} />
          <NativeSelect name="personId" defaultValue="" className="flex-1" aria-label="Résztvevő hozzáadása">
            <option value="">Valaki más is jön…</option>
            {others.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}{p.role === "crew" ? ` (${roleLabel.crew})` : ""}
              </option>
            ))}
          </NativeSelect>
          <Button type="submit" variant="outline">
            <UserPlus /> Hozzáadás
          </Button>
        </form>
      )}
    </section>
  );
}

function Plate({ car }: { car: { plate: string; color: AccentKey } | null }) {
  if (!car) return <>?</>;
  const a = ACCENTS[car.color];
  return <span className={cn("rounded px-1 font-mono text-xs", a.soft, a.text)}>{car.plate}</span>;
}
