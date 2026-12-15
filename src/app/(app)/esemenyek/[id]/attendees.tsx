import { Bike, Car, Footprints, TramFront, UserPlus } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { ACCENTS } from "@/lib/colors";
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
      <SectionTitle icon={Users} color="indigo" className="mb-1">Ki mikor indul, ki mikor ér haza</SectionTitle>
      <p className="mb-2 text-xs text-muted-foreground">
        Az autók beosztása a Gyülekezés és a Hazaindulás lépésnél van. Saját úton: indulás = gyülekező − menetidő − {arrivalBufferMin} perc ráhagyás.
      </p>
      <ul className="flex flex-col gap-1.5">
        {attendees.map((a) => {
          const Icon = modeIcon[a.mode];
          const there = a.ep.goesDirect ? "helyszín" : startLabel;
          return (
            <li key={a.ep.id} data-person={a.person.name}>
              <details className={cn("rounded-xl border open:bg-muted/30", a.person.id === meId && "border-primary")}>
                <summary className={cn("flex cursor-pointer list-none items-center gap-3 px-3 py-2.5", !a.ep.attending && "text-muted-foreground")}>
                  <span className="flex w-12 shrink-0 flex-col font-mono leading-tight tabular-nums">
                    <span data-testid="leave">{a.ep.attending ? (a.leaveAt ? formatTime(a.leaveAt) : "?") : "–"}</span>
                    {a.ep.attending && a.homeAt && <span className="text-xs text-muted-foreground" data-testid="home">{formatTime(a.homeAt)}</span>}
                  </span>
                  <Avatar name={a.person.name} seed={a.person.id} pictureId={a.person.pictureId} size="sm" className={cn(!a.ep.attending && "opacity-50 grayscale")} />
                  <span className={cn("min-w-0 flex-1", !a.ep.attending && "line-through")}>
                    {a.person.name}
                    {a.person.role === "crew" && <span className="ml-1 text-xs text-muted-foreground">({roleLabel.crew})</span>}
                  </span>
                  {a.ep.attending ? (
                    <span className="flex shrink-0 flex-col items-end gap-0.5 text-sm text-muted-foreground">
                      <How plan={a.gather} car={a.gatherCar} icon={Icon} place={there} dir="there" />
                      <How plan={a.disperse} car={a.disperseCar} icon={Icon} place="haza" dir="home" />
                    </span>
                  ) : (
                    <span className="text-sm">nem jön</span>
                  )}
                </summary>
                {a.ep.attending && (
                  <div className="flex flex-col gap-1 px-3 pb-2 text-sm text-muted-foreground">
                    <p>
                      <span className="font-medium text-foreground">Oda: </span>
                      {describe(a.gather, a.gatherCar, "there", a.leaveAt, a.origin, there, a.gatherNote)}
                    </p>
                    <p>
                      <span className="font-medium text-foreground">Haza: </span>
                      {describe(a.disperse, a.disperseCar, "home", a.homeAt, a.origin, "haza", a.disperseNote)}
                    </p>
                  </div>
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

type CarRef = Attendee["gatherCar"];
type Plan = Attendee["gather"];

function Plate({ car }: { car: CarRef }) {
  if (!car) return <>?</>;
  const a = ACCENTS[car.color];
  return <span className={cn("rounded px-1 text-xs", car.plate && "font-mono", a.soft, a.text)}>{car.name}</span>;
}

/** One short line: how someone gets there / home. */
function How({ plan, car, icon: Icon, place, dir }: { plan: Plan; car: CarRef; icon: typeof Car; place: string; dir: "there" | "home" }) {
  if (!plan || plan.kind === "away") return null;
  const arrow = dir === "there" ? "→" : "⌂";
  if (plan.kind === "driver") return <span className="flex items-center gap-1">{arrow} <Car className="size-3.5" /> vezet · <Plate car={car} /></span>;
  if (plan.kind === "rider")
    return <span className="flex items-center gap-1">{arrow} <Car className="size-3.5" /> {car?.driverName ?? "?"} {dir === "there" ? "hozza" : "viszi"}</span>;
  return (
    <span className="flex items-center gap-1">
      {arrow} <Icon className="size-3.5" /> {plan.travelMin != null ? `${plan.travelMin} p` : "?"}{dir === "there" ? ` → ${place}` : ""}
    </span>
  );
}

function describe(plan: Plan, car: CarRef, dir: "there" | "home", at: Date | null, origin: string | null, place: string, note: string | null) {
  const t = at ? formatTime(at) : "?";
  if (!plan) return "nincs ilyen lépés a menetrendben.";
  if (plan.kind === "away") return "–";
  if (plan.kind === "driver")
    return dir === "there" ? `vezeti: ${car?.name}, indulás ${t} (${origin ?? "?"}).` : `vezeti: ${car?.name}, otthon kb. ${t}.`;
  if (plan.kind === "rider") {
    if (dir === "there")
      return plan.stop === "home"
        ? `${car?.driverName ?? "?"} veszi fel otthonról (${car?.name}), legyen kész ${t}-kor.`
        : `${car?.driverName ?? "?"} autójával (${car?.name}), indulás ${t}.`;
    return plan.stop === "home" ? `${car?.driverName ?? "?"} viszi haza (${car?.name}), otthon kb. ${t}.` : `${car?.driverName ?? "?"} autójával (${car?.name}).`;
  }
  if (note) return note;
  return dir === "there" ? `saját úton, indulás ${t} · ${origin ?? "?"} → ${place}.` : `saját úton, otthon kb. ${t}.`;
}
