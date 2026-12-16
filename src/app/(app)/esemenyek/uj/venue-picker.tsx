"use client";

import Link from "next/link";
import { useState } from "react";
import { MapPin, Plus } from "lucide-react";
import { ChoiceSheet, type Choice } from "@/components/choice-sheet";
import { buttonVariants } from "@/components/ui/button";

/** Venue choice; with none chosen, offers to create one (coming back here with it selected). */
export function VenuePicker({ venues, defaultValue }: { venues: { id: string; name: string; sub: string | null }[]; defaultValue: string }) {
  const [value, setValue] = useState(defaultValue);
  const icon = <MapPin className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />;
  const choices: Choice[] = [
    { value: "", label: "Még nincs helyszín", icon: <MapPin className="size-5 shrink-0 text-muted-foreground" aria-hidden /> },
    ...venues.map((v) => ({ value: v.id, label: v.name, sub: v.sub, icon })),
  ];
  return (
    <div className="flex flex-col gap-2">
      <ChoiceSheet name="venueId" id="venueId" title="Helyszín" choices={choices} defaultValue={value} onChange={setValue} testId="venue" />
      {!value && (
        <Link href="/helyszinek/uj?next=/esemenyek/uj" className={buttonVariants({ variant: "outline", size: "lg", className: "h-11 self-start" })} data-testid="new-venue">
          <Plus /> Új helyszín létrehozása
        </Link>
      )}
    </div>
  );
}
