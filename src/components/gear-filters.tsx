"use client";

import { useMemo, useState } from "react";
import { ArrowDownWideNarrow, MapPin, Search, User, X } from "lucide-react";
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
type Tipus = "" | "container" | "item";
export type FilterOption = { value: string; label: string; n: number };

export const SELECT =
  "h-10 w-full appearance-none truncate rounded-xl border bg-transparent pr-7 pl-9 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";
export const ON = "border-amber-600 text-amber-700 dark:text-amber-300";

/** An option list without the empty ones (the "all" option and the current choice always stay). */
const nonEmpty = (opts: FilterOption[], current: string) => opts.filter((o) => o.value === "" || o.n > 0 || o.value === current);

/**
 * The gear filters as laid out on the gear page: the type as a segmented control (with counts),
 * where it is and whose it is as the phone's own pickers ("Próbaterem (3)"), then the name search
 * and the Méret / Név order; "N találat · Szűrők törlése" while anything filters.
 * Only the layout: the gear page keeps its state in the URL, popups in React state.
 */
export function FilterFields({
  types,
  tipus,
  onTipus,
  places,
  hol,
  onHol,
  placeLabel = "Hol van",
  owners,
  kie,
  onKie,
  q,
  onQ,
  sort,
  onSort,
  total,
  onClear,
  className,
  noTypes,
}: {
  types: FilterOption[];
  tipus: string;
  onTipus: (v: Tipus) => void;
  places: FilterOption[];
  hol: string;
  onHol: (v: string) => void;
  placeLabel?: string;
  owners: FilterOption[];
  kie: string;
  onKie: (v: string) => void;
  q: string;
  onQ: (v: string) => void;
  /** omit to leave out the order switch */
  sort?: string;
  onSort?: (v: "" | "nev") => void;
  total: number;
  onClear: () => void;
  className?: string;
  /** leave out the type switch (e.g. only items can be picked) */
  noTypes?: boolean;
}) {
  const active = Boolean(tipus || hol || kie || q.trim());
  return (
    <div className={cn("flex flex-col gap-2", className)} data-testid="filters">
      <div hidden={noTypes} role="radiogroup" aria-label="Típus" className="grid grid-cols-3 rounded-xl border bg-muted/40 p-1">
        {types.map((t) => {
          const on = tipus === t.value;
          return (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onTipus(t.value as Tipus)}
              className={cn(
                "flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium transition-colors",
                on ? "bg-amber-600 text-white shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
              <span className={cn("text-xs tabular-nums", on ? "opacity-80" : "opacity-60")}>{t.n}</span>
            </button>
          );
        })}
      </div>
      <div className="flex gap-2">
        <label className="relative flex min-w-0 flex-[3] items-center">
          <MapPin className="pointer-events-none absolute left-3 size-4 text-muted-foreground" aria-hidden />
          <span className="sr-only">{placeLabel}</span>
          <select value={hol} onChange={(e) => onHol(e.target.value)} data-testid="place-filter" className={cn(SELECT, hol && ON)}>
            {nonEmpty(places, hol).map((p) => (
              <option key={p.value} value={p.value}>
                {p.label} ({p.n})
              </option>
            ))}
          </select>
          <span className="pointer-events-none absolute right-3 text-xs text-muted-foreground" aria-hidden>▾</span>
        </label>
        <label className="relative flex min-w-0 flex-[2] items-center">
          <User className="pointer-events-none absolute left-3 size-4 text-muted-foreground" aria-hidden />
          <span className="sr-only">Kié</span>
          <select value={kie} onChange={(e) => onKie(e.target.value)} data-testid="owner-filter" className={cn(SELECT, kie && ON)}>
            {nonEmpty(owners, kie).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label} ({o.n})
              </option>
            ))}
          </select>
          <span className="pointer-events-none absolute right-3 text-xs text-muted-foreground" aria-hidden>▾</span>
        </label>
      </div>
      <div className="flex gap-2">
        <label className="relative flex min-w-0 flex-[3] items-center">
          <Search className="pointer-events-none absolute left-3 size-4 text-muted-foreground" aria-hidden />
          <span className="sr-only">Keresés név szerint</span>
          <input
            type="search"
            value={q}
            onChange={(e) => onQ(e.target.value)}
            placeholder="Keresés név szerint…"
            data-testid="search"
            className="h-10 w-full rounded-xl border bg-transparent pr-3 pl-9 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
          />
        </label>
        {onSort && (
          <label className="relative flex min-w-0 flex-[2] items-center">
            <ArrowDownWideNarrow className="pointer-events-none absolute left-3 size-4 text-muted-foreground" aria-hidden />
            <span className="sr-only">Sorrend</span>
            <select value={sort ?? ""} onChange={(e) => onSort(e.target.value as "" | "nev")} data-testid="sort" className={SELECT}>
              <option value="">Méret</option>
              <option value="nev">Név</option>
            </select>
            <span className="pointer-events-none absolute right-3 text-xs text-muted-foreground" aria-hidden>▾</span>
          </label>
        )}
      </div>
      {active && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span data-testid="result-count">{total} találat</span>
          <button type="button" onClick={onClear} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-muted hover:text-foreground">
            <X className="size-3.5" aria-hidden /> Szűrők törlése
          </button>
        </div>
      )}
    </div>
  );
}

const placeOk = (g: FilterGear, h: string) =>
  !h || (h === "practice_room" ? g.home === "practice_room" : g.home === "person_home" && g.homePersonId === h);
const ownerOk = (g: FilterGear, k: string) => !k || (k === "kozos" ? g.ownerId == null : g.ownerId === k);

/** Filter state for a list of gear (type, where it lives, whose it is, name, order). */
export function useGearFilter() {
  const [tipus, setTipus] = useState<Tipus>("");
  const [hol, setHol] = useState("");
  const [kie, setKie] = useState("");
  const [q, setQ] = useState("");
  /** "" = by size (bigger first), then name; "nev" = by name */
  const [sort, setSort] = useState<"" | "nev">("");
  const needle = q.trim().toLocaleLowerCase("hu");
  /** the name search alone */
  const hit = (g: { name: string }) => !needle || g.name.toLocaleLowerCase("hu").includes(needle);
  /** where it lives and whose it is */
  const placeAndOwner = (g: FilterGear) => placeOk(g, hol) && ownerOk(g, kie);
  const match = (g: FilterGear) => (!tipus || g.kind === tipus) && placeAndOwner(g) && hit(g);
  const reset = () => {
    setTipus("");
    setHol("");
    setKie("");
    setQ("");
  };
  return { tipus, setTipus, hol, setHol, kie, setKie, q, setQ, sort, setSort, hit, placeAndOwner, match, reset };
}
export type GearFilterState = ReturnType<typeof useGearFilter>;

/**
 * The filter block for a list of gear held in React state (popups, the template editor).
 * `ofType` says what a type tab lists (default: that kind) and `found` what the search finds
 * (default: the name), so a list can work exactly like the gear page. Every option shows how
 * many it would list given the other filters; places and owners with none are left out.
 */
export function GearFilters({
  f,
  gear,
  people,
  ofType = (g, t) => !t || g.kind === t,
  found,
  withSort,
  className,
  noTypes,
}: {
  f: GearFilterState;
  gear: FilterGear[];
  people: Named[];
  ofType?: (g: FilterGear, t: Tipus) => boolean;
  found?: (g: FilterGear) => boolean;
  /** the Méret / Név order switch next to the search */
  withSort?: boolean;
  className?: string;
  /** leave out the type switch */
  noTypes?: boolean;
}) {
  const nameOf = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people]);
  const byName = (a: string, b: string) => (nameOf.get(a) ?? "").localeCompare(nameOf.get(b) ?? "", "hu");
  const find = found ?? f.hit;
  const base = (g: FilterGear) => ofType(g, f.tipus) && find(g);
  const n = (keep: (g: FilterGear) => boolean) => gear.filter(keep).length;

  const types: FilterOption[] = (
    [
      ["", "Mind"],
      ["container", "Csomagok"],
      ["item", "Tárgyak"],
    ] as const
  ).map(([value, label]) => ({ value, label, n: n((g) => ofType(g, value) && f.hit(g) && f.placeAndOwner(g)) }));
  const homes = [...new Set(gear.flatMap((g) => (g.home === "person_home" && g.homePersonId ? [g.homePersonId] : [])))].sort(byName);
  const place = (h: string) => n((g) => base(g) && placeOk(g, h) && ownerOk(g, f.kie));
  const places: FilterOption[] = [
    { value: "", label: "Bárhol", n: place("") },
    { value: "practice_room", label: "Próbaterem", n: place("practice_room") },
    ...homes.map((id) => ({ value: id, label: `${nameOf.get(id) ?? "?"} otthon`, n: place(id) })),
  ];
  const ownerIds = [...new Set(gear.flatMap((g) => (g.ownerId ? [g.ownerId] : [])))].sort(byName);
  const owner = (k: string) => n((g) => base(g) && placeOk(g, f.hol) && ownerOk(g, k));
  const owners: FilterOption[] = [
    { value: "", label: "Bárkié", n: owner("") },
    { value: "kozos", label: "Közös", n: owner("kozos") },
    ...ownerIds.map((id) => ({ value: id, label: nameOf.get(id) ?? "?", n: owner(id) })),
  ];

  return (
    <FilterFields
      className={className}
      types={types}
      tipus={f.tipus}
      onTipus={f.setTipus}
      places={places}
      hol={f.hol}
      onHol={f.setHol}
      placeLabel="Hol lakik"
      owners={owners}
      kie={f.kie}
      onKie={f.setKie}
      q={f.q}
      onQ={f.setQ}
      sort={withSort ? f.sort : undefined}
      onSort={withSort ? f.setSort : undefined}
      total={n((g) => base(g) && f.placeAndOwner(g))}
      onClear={f.reset}
      noTypes={noTypes}
    />
  );
}
