"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { FilterFields, type FilterOption } from "@/components/gear-filters";
import { cn } from "@/lib/utils";

export type { FilterOption };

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

  return (
    <FilterFields
      className={cn("mb-3", pending && "opacity-70")}
      types={types}
      tipus={tipus}
      onTipus={(v) => go({ tipus: v })}
      places={places}
      hol={hol}
      onHol={(v) => go({ hol: v })}
      owners={owners}
      kie={kie}
      onKie={(v) => go({ kie: v })}
      q={q}
      onQ={setQ}
      sort={sort}
      onSort={(v) => go({ rend: v })}
      total={total}
      onClear={() => {
        setQ("");
        go({ tipus: "", hol: "", kie: "", q: "" });
      }}
    />
  );
}
