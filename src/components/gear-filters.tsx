"use client";

import { useMemo, useState } from "react";
import { MapPin, Search, User, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** What the filters look at. */
export type FilterGear = {
  name: string;
  kind: "item" | "container";
  home: "practice_room" | "person_home";
  homePersonId: string | null;
  /** null = közös */
  ownerId: string | null;
};
type Named = { id: string; name: string };

const TYPES = [
  { value: "", label: "Mind" },
  { value: "container", label: "Csomagok" },
  { value: "item", label: "Tárgyak" },
] as const;

const SELECT =
  "h-10 w-full appearance-none truncate rounded-xl border bg-transparent pr-3 pl-9 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

/** Filter state for a list of gear (type, where it lives, whose it is, name). */
export function useGearFilter() {
  const [tipus, setTipus] = useState<"" | "container" | "item">("");
  const [hol, setHol] = useState("");
  const [kie, setKie] = useState("");
  const [q, setQ] = useState("");
  const needle = q.trim().toLocaleLowerCase("hu");
  const match = (g: FilterGear) =>
    (!tipus || g.kind === tipus) &&
    (!hol || (hol === "practice_room" ? g.home === "practice_room" : g.home === "person_home" && g.homePersonId === hol)) &&
    (!kie || (kie === "kozos" ? g.ownerId == null : g.ownerId === kie)) &&
    (!needle || g.name.toLocaleLowerCase("hu").includes(needle));
  const reset = () => {
    setTipus("");
    setHol("");
    setKie("");
    setQ("");
  };
  return { tipus, setTipus, hol, setHol, kie, setKie, q, setQ, match, reset, active: Boolean(tipus || hol || kie || needle) };
}
export type GearFilterState = ReturnType<typeof useGearFilter>;

/**
 * Type (segmented), where it lives, whose it is (both the phone's own picker) and a name search.
 * Only places and owners that some gear actually has are offered.
 */
export function GearFilters({ f, gear, people, className }: { f: GearFilterState; gear: FilterGear[]; people: Named[]; className?: string }) {
  const nameOf = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people]);
  const byName = (a: string, b: string) => (nameOf.get(a) ?? "").localeCompare(nameOf.get(b) ?? "", "hu");
  const homes = [...new Set(gear.flatMap((g) => (g.home === "person_home" && g.homePersonId ? [g.homePersonId] : [])))].sort(byName);
  const owners = [...new Set(gear.flatMap((g) => (g.ownerId ? [g.ownerId] : [])))].sort(byName);
  return (
    <div className={cn("flex flex-col gap-2", className)} data-testid="gear-filters">
      <div role="radiogroup" aria-label="Típus" className="grid grid-cols-3 rounded-xl border bg-muted/40 p-1">
        {TYPES.map((t) => (
          <button
            key={t.value}
            type="button"
            role="radio"
            aria-checked={f.tipus === t.value}
            onClick={() => f.setTipus(t.value)}
            className={cn(
              "flex min-h-9 items-center justify-center rounded-lg px-2 text-sm font-medium",
              f.tipus === t.value ? "bg-amber-600 text-white shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="relative flex min-w-0 items-center">
          <MapPin className="pointer-events-none absolute left-3 size-4 text-muted-foreground" aria-hidden />
          <span className="sr-only">Hol lakik</span>
          <select value={f.hol} onChange={(e) => f.setHol(e.target.value)} className={cn(SELECT, f.hol && "border-amber-600 text-amber-700 dark:text-amber-300")} data-testid="filter-place">
            <option value="">Bárhol</option>
            <option value="practice_room">Próbaterem</option>
            {homes.map((id) => (
              <option key={id} value={id}>{nameOf.get(id) ?? "?"} otthon</option>
            ))}
          </select>
        </label>
        <label className="relative flex min-w-0 items-center">
          <User className="pointer-events-none absolute left-3 size-4 text-muted-foreground" aria-hidden />
          <span className="sr-only">Kié</span>
          <select value={f.kie} onChange={(e) => f.setKie(e.target.value)} className={cn(SELECT, f.kie && "border-amber-600 text-amber-700 dark:text-amber-300")} data-testid="filter-owner">
            <option value="">Bárkié</option>
            <option value="kozos">Közös</option>
            {owners.map((id) => (
              <option key={id} value={id}>{nameOf.get(id) ?? "?"}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="relative flex min-w-0 items-center">
        <Search className="pointer-events-none absolute left-3 size-4 text-muted-foreground" aria-hidden />
        <input
          value={f.q}
          onChange={(e) => f.setQ(e.target.value)}
          placeholder="Keresés"
          aria-label="Keresés névre"
          className="h-10 w-full rounded-xl border bg-transparent pr-8 pl-9 text-sm outline-none dark:bg-input/30"
          data-testid="filter-search"
        />
        {f.q && (
          <button type="button" onClick={() => f.setQ("")} className="absolute right-2 text-muted-foreground" aria-label="Keresés törlése">
            <X className="size-4" />
          </button>
        )}
      </label>
    </div>
  );
}
