"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Check } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { GearPicture, bySizeThenName } from "@/components/gear-picture";
import { cn } from "@/lib/utils";
import type { BundleSize, GearKind } from "@/db/schema";
import { buildContents, duplicateItems, groupSame, type ContentRow } from "@/lib/gear-tree";
import { GearFilters, useGearFilter, type FilterGear } from "@/components/gear-filters";

export type PickerGear = FilterGear & { id: string; kind: GearKind; size: BundleSize | null; pictureId: string | null };

/**
 * Tick containers and items for a gear template, listed like on the gear page:
 * "Mind" shows containers (with what's inside) and items in no container, "Csomagok" only
 * containers, "Tárgyak" every item; the search also finds a container by what's in it.
 * Bigger first, then by name (or by name only). A warning lists anything that would come twice.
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

  const order = (a: PickerGear, b: PickerGear) => (f.sort === "nev" ? a.name.localeCompare(b.name, "hu") : bySizeThenName(a, b));
  const inside = (cid: string) => (contents.byContainer.get(cid) ?? []).flatMap((i) => byId.get(i) ?? []).sort(order);
  const containersOf = (iid: string) => (contents.byItem.get(iid) ?? []).filter((c) => byId.has(c));
  // As on the gear page: "Mind" lists containers and items in no container.
  const ofType = (g: { kind: GearKind; name: string } & Partial<PickerGear>, t: "" | "container" | "item") =>
    t ? g.kind === t : g.kind === "container" || containersOf(g.id!).length === 0;
  // Without a type, a container is found by what's inside it too.
  const found = (g: Partial<PickerGear> & { name: string; kind: GearKind }) => f.hit(g) || (!f.tipus && g.kind === "container" && inside(g.id!).some(f.hit));
  const visible = (g: PickerGear) => ofType(g, f.tipus) && found(g) && f.placeAndOwner(g);
  const sorted = [...gear].sort(order);
  const nShown = sorted.filter(visible).length;

  // Filtered-out cards stay in the form (hidden), so what was ticked is still saved.
  // The whole card toggles: chosen ones are fully there with a thin amber frame and a tick,
  // the rest a little muted.
  const card = (g: PickerGear) => {
    const on = chosen.has(g.id);
    const container = g.kind === "container";
    const items = container ? inside(g.id) : [];
    const via = container ? [] : containersOf(g.id).filter((c) => chosen.has(c)).map((c) => byId.get(c)!.name);
    const homes = container ? [] : containersOf(g.id).map((c) => byId.get(c)!.name);
    const sub = container ? (items.length ? null : "üres csomag") : via.length ? `már benne: ${via.join(", ")}` : homes.length ? `${homes.join(", ")} csomagban` : null;
    return (
      <label
        key={g.id}
        hidden={!visible(g)}
        data-gear={g.name}
        data-chosen={on || undefined}
        className={cn(
          "relative flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-xl border bg-card shadow-sm transition-[opacity,filter,border-color] has-focus-visible:ring-2 has-focus-visible:ring-ring/50",
          on ? "border-amber-500/70 bg-amber-500/5" : "opacity-60 saturate-50 hover:opacity-80",
        )}
      >
        <input type="checkbox" name="bundleIds" value={g.id} checked={on} onChange={() => toggle(g.id)} className="sr-only" />
        <span className="flex min-w-0 items-center gap-3 p-2 pr-10">
          <GearPicture pictureId={g.pictureId} name={g.name} kind={g.kind} size={g.size} className="size-14" />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate text-base font-medium">{g.name}</span>
              {container && (
                <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-700 tabular-nums dark:text-amber-300" aria-label={`${items.length} tárgy van benne`}>
                  {items.length}
                </span>
              )}
            </span>
            {sub && <span className="truncate text-xs text-muted-foreground">{sub}</span>}
          </span>
        </span>
        <span
          className={cn(
            "absolute top-2 right-2 flex size-6 items-center justify-center rounded-full border",
            on ? "border-amber-500 bg-amber-500 text-white" : "border-muted-foreground/40",
          )}
          aria-hidden
        >
          {on && <Check className="size-4" />}
        </span>
        {/* What's in it, as on the gear page (only shown; items are picked under "Tárgyak"). */}
        {container && items.length > 0 && f.tipus !== "container" && (
          <span className="flex flex-wrap gap-1.5 border-t bg-muted/30 px-3 py-2.5" data-testid="inside">
            {groupSame(items).map(({ item: it, count }) => (
              <span key={it.id} className="inline-flex items-center gap-2 rounded-full border bg-background py-1 pr-3.5 pl-1 text-sm">
                <Avatar kind="bundle" name={it.name} pictureId={it.pictureId} size="sm" className="rounded-full" /> {it.name}
                {count > 1 && (
                  <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-xs font-semibold text-amber-700 tabular-nums dark:text-amber-300" aria-label={`${count} darab`} data-testid="same-count">
                    {count} db
                  </span>
                )}
              </span>
            ))}
          </span>
        )}
      </label>
    );
  };

  if (!gear.length) return <p className="text-sm text-muted-foreground">Még nincs felvett cucc.</p>;
  return (
    <div className="flex flex-col gap-3">
      <GearFilters f={f} gear={gear} people={people} ofType={ofType} found={found} withSort />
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
      {nShown === 0 && <p className="text-sm text-muted-foreground">Itt most nincs ilyen cucc.</p>}
      <div className="flex flex-col gap-3" data-testid="template-gear">
        {sorted.map(card)}
      </div>
    </div>
  );
}
