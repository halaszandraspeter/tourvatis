"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowDownWideNarrow, MapPin, Search, User, X } from "lucide-react";
import { cn } from "@/lib/utils";

const SELECT =
  "h-10 w-full appearance-none truncate rounded-xl border bg-transparent pr-7 pl-9 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

export type FilterOption = { value: string; label: string; n: number };

/**
 * Mobile-first filters: a segmented control for the type (three equal buttons, thumb-sized),
 * a native select for the place (the phone's own picker, however many members), and a name
 * search. Changes apply at once via the URL, so the server renders the filtered list.
 */
export function FilterBar({
  types,
  places,
  owners,
  total,
  sort,
}: {
  types: FilterOption[];
  places: FilterOption[];
  owners: FilterOption[];
  total: number;
  sort: string;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(params.get("q") ?? "");
  const tipus = params.get("tipus") ?? "";
  const hol = params.get("hol") ?? "";
  const kie = params.get("kie") ?? "";

  const go = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    start(() => router.replace(next.size ? `/cuccok?${next}` : "/cuccok", { scroll: false }));
  };

  // Search applies after a short pause in typing.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => go({ q: q.trim() }), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the typed text triggers this
  }, [q]);

  const active = Boolean(tipus || hol || kie || q.trim());
  // (the sort order is a preference, not a filter, so it doesn't count as "active")
  return (
    <div className={cn("mb-3 flex flex-col gap-2", pending && "opacity-70")} data-testid="filters">
      <div role="radiogroup" aria-label="Típus" className="grid grid-cols-3 rounded-xl border bg-muted/40 p-1">
        {types.map((t) => {
          const on = tipus === t.value;
          return (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => go({ tipus: t.value })}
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
          <span className="sr-only">Hol van most</span>
          <select
            value={hol}
            onChange={(e) => go({ hol: e.target.value })}
            data-testid="place-filter"
            className={cn(SELECT, hol && "border-amber-600 text-amber-700 dark:text-amber-300")}
          >
            {places.map((p) => (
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
          <select
            value={kie}
            onChange={(e) => go({ kie: e.target.value })}
            data-testid="owner-filter"
            className={cn(SELECT, kie && "border-amber-600 text-amber-700 dark:text-amber-300")}
          >
            {owners.map((o) => (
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
          onChange={(e) => setQ(e.target.value)}
          placeholder="Keresés név szerint…"
          data-testid="search"
          className="h-10 w-full rounded-xl border bg-transparent pr-3 pl-9 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
        />
      </label>
        <label className="relative flex min-w-0 flex-[2] items-center">
          <ArrowDownWideNarrow className="pointer-events-none absolute left-3 size-4 text-muted-foreground" aria-hidden />
          <span className="sr-only">Sorrend</span>
          <select value={sort} onChange={(e) => go({ rend: e.target.value })} data-testid="sort" className={SELECT}>
            <option value="">Méret</option>
            <option value="nev">Név</option>
          </select>
          <span className="pointer-events-none absolute right-3 text-xs text-muted-foreground" aria-hidden>▾</span>
        </label>
      </div>
      {active && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span data-testid="result-count">{total} találat</span>
          <button
            type="button"
            onClick={() => {
              setQ("");
              go({ tipus: "", hol: "", kie: "", q: "" });
            }}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-muted hover:text-foreground"
          >
            <X className="size-3.5" aria-hidden /> Szűrők törlése
          </button>
        </div>
      )}
    </div>
  );
}
