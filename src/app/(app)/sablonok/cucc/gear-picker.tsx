"use client";

import { useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { SizeBadge } from "@/components/size-badge";
import type { BundleSize, GearKind } from "@/db/schema";
import { buildContents, duplicateItems, type ContentRow } from "@/lib/gear-tree";
import { GearFilters, useGearFilter, type FilterGear } from "@/components/gear-filters";

export type PickerGear = FilterGear & { id: string; kind: GearKind; size: BundleSize | null; pictureId: string | null };

/**
 * Tick containers and items for a gear template. Containers show what's inside; a warning lists
 * anything that would come twice (on its own and in a container, or in two containers).
 */
export function GearPicker({ gear, rows, initial, people }: { gear: PickerGear[]; rows: ContentRow[]; initial: string[]; people: { id: string; name: string }[] }) {
  const [chosen, setChosen] = useState(() => new Set(initial));
  const f = useGearFilter();
  const contents = useMemo(() => buildContents(rows), [rows]);
  const byId = useMemo(() => new Map(gear.map((g) => [g.id, g])), [gear]);
  const dups = duplicateItems(chosen, contents).filter((d) => byId.has(d.itemId));
  const toggle = (id: string) =>
    setChosen((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const containers = gear.filter((g) => g.kind === "container");
  const items = gear.filter((g) => g.kind === "item");
  const coveredBy = (itemId: string) => (contents.byItem.get(itemId) ?? []).filter((c) => chosen.has(c)).map((c) => byId.get(c)?.name ?? "?");

  // Filtered-out rows stay in the form (hidden), so what was ticked is still saved.
  const row = (g: PickerGear, sub: string | null) => (
    <label
      key={g.id}
      hidden={!f.match(g)}
      className="flex items-center gap-2.5 rounded-lg border px-3 py-2 text-sm has-checked:border-amber-400 has-checked:bg-amber-50 dark:has-checked:border-amber-700 dark:has-checked:bg-amber-950/40"
    >
      <input type="checkbox" name="bundleIds" value={g.id} checked={chosen.has(g.id)} onChange={() => toggle(g.id)} className="size-4 accent-amber-600" />
      <Avatar kind={g.kind === "container" ? "container" : "bundle"} name={g.name} pictureId={g.pictureId} size="sm" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{g.name}</span>
        {sub && <span className="truncate text-xs text-muted-foreground">{sub}</span>}
      </span>
      <SizeBadge size={g.size} />
    </label>
  );

  if (!gear.length) return <p className="text-sm text-muted-foreground">Még nincs felvett cucc.</p>;
  const nShown = gear.filter(f.match).length;
  return (
    <div className="flex flex-col gap-4">
      <GearFilters f={f} gear={gear} people={people} />
      {nShown === 0 && <p className="text-sm text-muted-foreground">Nincs ilyen cucc.</p>}
      {dups.length > 0 && (
        <div role="alert" data-testid="dup-warning" className="flex gap-2 rounded-lg border border-amber-500/60 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <div className="font-medium">Ezek többször szerepelnek:</div>
            <ul className="list-disc pl-4">
              {dups.map((d) => (
                <li key={d.itemId}>
                  {byId.get(d.itemId)!.name}: {d.sources.map((s) => (s === d.itemId ? "külön kiválasztva" : byId.get(s)?.name ?? "?")).join(" + ")}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {containers.some(f.match) && (
        <div className="flex flex-col gap-1.5">
          <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Csomagok</div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {containers.map((c) => {
              const inside = (contents.byContainer.get(c.id) ?? []).flatMap((i) => byId.get(i)?.name ?? []);
              return row(c, inside.length ? inside.join(", ") : "üres")
            })}
          </div>
        </div>
      )}
      {items.some(f.match) && (
        <div className="flex flex-col gap-1.5">
          <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Tárgyak</div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {items.map((it) => {
              const via = coveredBy(it.id);
              const homes = (contents.byItem.get(it.id) ?? []).flatMap((c) => byId.get(c)?.name ?? []);
              return row(it, via.length ? `már benne: ${via.join(", ")}` : homes.length ? `${homes.join(", ")} csomagban` : null);
            })}
          </div>
        </div>
      )}
    </div>
  );
}
