"use client";

import { useState, type ReactNode } from "react";
import { DIALOG_CLASS, SHEET_BAR, useDialog } from "@/components/use-dialog";
import { Check, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { GearPicture, bySizeThenName } from "@/components/gear-picture";
import { groupSame } from "@/lib/gear-tree";
import { Avatar } from "@/components/avatar";
import type { BundleSize } from "@/db/schema";
import { GearFilters, useGearFilter, type FilterGear } from "@/components/gear-filters";

/** Gear shown as a card, like on the gear template picker (picture with size, what's inside). */
export type PickGear = {
  pictureId: string | null;
  container: boolean;
  size: BundleSize | null;
  /** containers: what's inside (same names are shown once, with "2 db") */
  contents?: { name: string; pictureId: string | null }[];
};
export type PickItem = {
  id: string;
  label: string;
  sub?: string | null;
  avatar?: ReactNode;
  gear?: PickGear;
  /** gear: whose it is (null: közös; undefined: not known) */
  ownerId?: string | null;
  ownerName?: string | null;
  /** gear: what the filters go by (with `filters` on the dialog) */
  filter?: FilterGear;
};
export type PickGroup = { title: string; items: PickItem[] };

/**
 * "+ utas" / "+ cucc": a button that opens a list to tick several items and add them at once.
 * Renders nothing when there is nothing left to pick.
 */
export function PickDialog({
  label,
  title,
  groups,
  onConfirm,
  testId,
  iconOnly = false,
  filters,
}: {
  label: string;
  title: string;
  groups: PickGroup[];
  onConfirm: (ids: string[]) => void;
  testId?: string;
  /** a square "+" (for a section's title row); label becomes its accessible name */
  iconOnly?: boolean;
  /** gear: the usual cucc filters (where it lives, whose, name) over the items' `filter` */
  filters?: { people: { id: string; name: string }[]; noTypes?: boolean };
}) {
  const { attach, open: openDialog, close: closeDialog, onTouchStart, onTouchMove, onTouchEnd } = useDialog();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const f = useGearFilter();
  const all = groups.filter((g) => g.items.length > 0);
  if (!all.length) return null;
  const open = () => {
    f.reset();
    openDialog();
  };
  const filterGear = filters ? all.flatMap((g) => g.items.flatMap((it) => (it.filter ? [it.filter] : []))) : [];
  const shown = filters ? all.map((g) => ({ ...g, items: g.items.filter((it) => !it.filter || f.match(it.filter)) })).filter((g) => g.items.length > 0) : all;

  const toggle = (id: string) =>
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const close = (then?: () => void) => {
    closeDialog(then);
    setPicked(new Set());
  };

  return (
    <>
      {iconOnly ? (
        <Button type="button" variant="outline" size="icon-lg" className="size-11 shrink-0" onClick={open} aria-label={label} title={label} data-testid={testId}>
          <Plus className="size-5" />
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-11 self-start border-dashed px-4 text-muted-foreground"
          onClick={open}
          data-testid={testId}
        >
          <Plus /> {label}
        </Button>
      )}
      <dialog
        ref={attach}
        onClose={() => setPicked(new Set())}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
        className={DIALOG_CLASS}
      >
        <div className={cn("border-b", SHEET_BAR)} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd} data-testid="sheet-bar">
          <div className="mx-auto mt-2.5 h-1.5 w-12 rounded-full bg-muted-foreground/40 sm:hidden" aria-hidden />
          <div className="flex items-center justify-between px-4 py-3">
            <h2 className="font-semibold">{title}</h2>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Bezárás" onClick={() => close()} className="max-sm:hidden">
              <X />
            </Button>
          </div>
        </div>
        {filters && <GearFilters f={f} gear={filterGear} people={filters.people} noTypes={filters.noTypes} className="border-b px-3 pt-2 pb-3" />}
        <div data-scroll className="max-h-[60vh] overflow-y-auto overscroll-contain px-2 py-2 max-sm:max-h-[50dvh]">
          {filters && !shown.length && <p className="px-3 py-6 text-center text-sm text-muted-foreground">Nincs ilyen cucc.</p>}
          {shown.map((g) => (
            <div key={g.title} className="mb-2">
              <div className="px-2 py-1 text-xs font-medium text-muted-foreground uppercase">{g.title}</div>
              <ul className={cn("flex flex-col", g.items.some((it) => it.gear) && "gap-2 px-1")}>
                {(g.items.every((it) => it.gear) ? [...g.items].sort((a, b) => bySizeThenName({ name: a.label, size: a.gear!.size }, { name: b.label, size: b.gear!.size })) : g.items).map((it) => {
                  const on = picked.has(it.id);
                  if (it.gear) return <GearCard key={it.id} item={it} gear={it.gear} on={on} onToggle={() => toggle(it.id)} />;
                  return (
                    <li key={it.id}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        data-pick={it.label}
                        onClick={() => toggle(it.id)}
                        className={cn(
                          "flex min-h-12 w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-muted",
                          on && "bg-primary/15",
                        )}
                      >
                        <span
                          className={cn(
                            "flex size-5 shrink-0 items-center justify-center rounded-md border",
                            on ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/50",
                          )}
                          aria-hidden
                        >
                          {on && <Check className="size-3.5" />}
                        </span>
                        {it.avatar}
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate">{it.label}</span>
                          {it.sub && <span className="truncate text-xs text-muted-foreground">{it.sub}</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-2 border-t px-4 py-3">
          <Button
            type="button"
            disabled={picked.size === 0}
            onClick={() => {
              const ids = [...picked];
              // Show the change at once; the popup's history entry is removed meanwhile.
              onConfirm(ids);
              close();
            }}
            data-testid={testId ? `${testId}-ok` : undefined}
          >
            Hozzáadás{picked.size ? ` (${picked.size})` : ""}
          </Button>
        </div>
      </dialog>
    </>
  );
}

/**
 * A piece of gear to tick: the whole card toggles. Chosen ones are fully there with an amber frame
 * and a tick; the rest a little muted (as on the gear template picker).
 */
export function GearCard({ item, gear, on, onToggle }: { item: PickItem; gear: PickGear; on: boolean; onToggle: () => void }) {
  const inside = gear.container ? groupSame(gear.contents ?? []) : [];
  return (
    <li>
      <button
        type="button"
        role="checkbox"
        aria-checked={on}
        data-pick={item.label}
        onClick={onToggle}
        className={cn(
          "relative flex w-full min-w-0 flex-col overflow-hidden rounded-xl border bg-card text-left shadow-sm transition-[opacity,filter,border-color]",
          on ? "border-amber-500/70 bg-amber-500/5" : "opacity-60 saturate-50 hover:opacity-80",
        )}
      >
        <span className="flex min-w-0 items-center gap-3 p-2 pr-10">
          <GearPicture pictureId={gear.pictureId} name={item.label} kind={gear.container ? "container" : "item"} size={gear.size} className="size-14" />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate text-base font-medium">{item.label}</span>
              {gear.container && (
                <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-700 tabular-nums dark:text-amber-300" aria-label={`${gear.contents?.length ?? 0} tárgy van benne`}>
                  {gear.contents?.length ?? 0}
                </span>
              )}
            </span>
            {item.sub && <span className="truncate text-xs text-muted-foreground">{item.sub}</span>}
          </span>
        </span>
        <span
          className={cn("absolute top-2 right-2 flex size-6 items-center justify-center rounded-full border", on ? "border-amber-500 bg-amber-500 text-white" : "border-muted-foreground/40")}
          aria-hidden
        >
          {on && <Check className="size-4" />}
        </span>
        {inside.length > 0 && (
          <span className="flex flex-wrap gap-1.5 border-t bg-muted/30 px-3 py-2">
            {inside.map(({ item: it, count }) => (
              <span key={it.name} className="inline-flex max-w-full min-w-0 items-center gap-2 rounded-full border bg-background py-1 pr-3.5 pl-1 text-sm">
                <Avatar kind="bundle" name={it.name} pictureId={it.pictureId} size="sm" className="shrink-0 rounded-full" />
                <span className="min-w-0 truncate">{it.name}</span>
                {count > 1 && (
                  <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-xs font-semibold text-amber-700 tabular-nums dark:text-amber-300" aria-label={`${count} darab`}>
                    {count} db
                  </span>
                )}
              </span>
            ))}
          </span>
        )}
      </button>
    </li>
  );
}
