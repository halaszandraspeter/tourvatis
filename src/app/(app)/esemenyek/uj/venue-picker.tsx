"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { MapPin, Plus } from "lucide-react";
import { ChoiceSheet, type Choice } from "@/components/choice-sheet";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Venue choice; with none chosen, offers to create one (coming back here with it selected) and
 * mutes the rest of the form, since anything typed there would be lost on the way.
 */
export function VenuePicker({
  venues,
  defaultValue,
  children,
}: {
  venues: { id: string; name: string; sub: string | null }[];
  defaultValue: string;
  /** the rest of the form */
  children: ReactNode;
}) {
  const [value, setValue] = useState(defaultValue);
  const icon = <MapPin className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />;
  const choices: Choice[] = [
    { value: "", label: "Még nincs helyszín", icon: <MapPin className="size-5 shrink-0 text-muted-foreground" aria-hidden /> },
    ...venues.map((v) => ({ value: v.id, label: v.name, sub: v.sub, icon })),
  ];
  return (
    <>
    <div className="flex flex-col gap-2">
      <ChoiceSheet name="venueId" id="venueId" title="Helyszín" choices={choices} defaultValue={value} onChange={setValue} testId="venue" />
      {!value && (
        <Link href="/helyszinek/uj?next=/esemenyek/uj" className={buttonVariants({ variant: "outline", size: "lg", className: "h-11 self-start" })} data-testid="new-venue">
          <Plus /> Új helyszín létrehozása
        </Link>
      )}
    </div>
    {!value && <p className="text-sm text-muted-foreground" data-testid="pick-venue-first">Előbb válassz vagy hozz létre helyszínt.</p>}
    <fieldset disabled={!value} className={cn("flex flex-col gap-4 transition-opacity", !value && "pointer-events-none opacity-40")} data-testid="event-rest">
      {children}
    </fieldset>
    </>
  );
}
