"use client";

import { useState } from "react";
import { ArrowDownWideNarrow, Plus, Search, User, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DIALOG_CLASS, SHEET_BAR, useDialog } from "@/components/use-dialog";
import { GearCard, type PickItem } from "@/components/pick-dialog";
import { ON, SELECT } from "@/components/gear-filters";
import { bySizeThenName } from "@/components/gear-picture";
import { cn } from "@/lib/utils";

type Tab = "koncert" | "minden";

/**
 * "+ cucc" on a car: tick gear cards and add them at once.
 * Koncertre: the event's needed gear (not in a car yet, brought from home, in another car).
 * Minden: every container and every item in no container that is where this trip starts
 * (so gear can be packed ahead for another gig, or left in a car).
 * Then whose it is and the order (as on the gear page), and a name search.
 */
export function CarGearPicker({
  title,
  concert,
  all,
  onConfirm,
  testId,
}: {
  title: string;
  concert: PickItem[];
  all: PickItem[];
  onConfirm: (ids: string[]) => void;
  testId?: string;
}) {
  const { attach, open, close: closeDialog, onTouchStart, onTouchMove, onTouchEnd } = useDialog();
  const [tab, setTab] = useState<Tab>(concert.length ? "koncert" : "minden");
  const [kie, setKie] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"" | "nev">("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  if (!concert.length && !all.length) return null;

  const reset = () => {
    setPicked(new Set());
    setKie("");
    setQ("");
  };
  const close = () => {
    closeDialog();
    reset();
  };
  const toggle = (id: string) =>
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const needle = q.trim().toLocaleLowerCase("hu");
  const hit = (it: PickItem) => !needle || it.label.toLocaleLowerCase("hu").includes(needle);
  const ownerOk = (it: PickItem, k: string) => !k || (k === "kozos" ? it.ownerId === null : it.ownerId === k);
  const listOf = (t: Tab) => (t === "koncert" ? concert : all);
  const shown = listOf(tab)
    .filter((it) => hit(it) && ownerOk(it, kie))
    .sort((a, b) =>
      sort === "nev" ? a.label.localeCompare(b.label, "hu") : bySizeThenName({ name: a.label, size: a.gear?.size ?? null }, { name: b.label, size: b.gear?.size ?? null }),
    );
  const count = (t: Tab) => listOf(t).filter((it) => hit(it) && ownerOk(it, kie)).length;
  // Owners on this tab (with what the search leaves), names in order; Közös and Bárkié first.
  const base = listOf(tab).filter(hit);
  const owners = [...new Map(base.flatMap((it) => (it.ownerId ? [[it.ownerId, it.ownerName ?? "?"] as const] : []))).entries()].sort((a, b) =>
    a[1].localeCompare(b[1], "hu"),
  );
  const n = (k: string) => base.filter((it) => ownerOk(it, k)).length;
  const ownerOptions = [
    { value: "", label: "Bárkié", n: n("") },
    { value: "kozos", label: "Közös", n: n("kozos") },
    ...owners.map(([id, name]) => ({ value: id, label: name, n: n(id) })),
  ].filter((o) => o.value === "" || o.n > 0 || o.value === kie);

  return (
    <>
      <Button type="button" variant="outline" size="lg" className="h-11 self-start border-dashed px-4 text-muted-foreground" onClick={open} data-testid={testId}>
        <Plus /> cucc
      </Button>
      <dialog
        ref={attach}
        onClose={reset}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
        className={DIALOG_CLASS}
      >
        <div className={cn("border-b", SHEET_BAR)} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd} data-testid="sheet-bar">
          <div className="mx-auto mt-2.5 h-1.5 w-12 rounded-full bg-muted-foreground/40 sm:hidden" aria-hidden />
          <div className="flex items-center justify-between px-4 py-3">
            <h2 className="font-semibold">{title}</h2>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Bezárás" onClick={close} className="max-sm:hidden">
              <X />
            </Button>
          </div>
        </div>
        <div className="flex flex-col gap-2 border-b px-3 py-2.5" data-testid="car-gear-filters">
          <div role="radiogroup" aria-label="Melyik cuccok" className="grid grid-cols-2 rounded-xl border bg-muted/40 p-1">
            {(
              [
                ["koncert", "Koncertre"],
                ["minden", "Minden"],
              ] as const
            ).map(([value, label]) => {
              const on = tab === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setTab(value)}
                  data-tab={value}
                  className={cn(
                    "flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium transition-colors",
                    on ? "bg-amber-600 text-white shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                  <span className={cn("text-xs tabular-nums", on ? "opacity-80" : "opacity-60")}>{count(value)}</span>
                </button>
              );
            })}
          </div>
          <div className="flex gap-2">
            <label className="relative flex min-w-0 flex-[3] items-center">
              <User className="pointer-events-none absolute left-3 size-4 text-muted-foreground" aria-hidden />
              <span className="sr-only">Kié</span>
              <select value={kie} onChange={(e) => setKie(e.target.value)} data-testid="owner-filter" className={cn(SELECT, kie && ON)}>
                {ownerOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label} ({o.n})
                  </option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-3 text-xs text-muted-foreground" aria-hidden>▾</span>
            </label>
            <label className="relative flex min-w-0 flex-[2] items-center">
              <ArrowDownWideNarrow className="pointer-events-none absolute left-3 size-4 text-muted-foreground" aria-hidden />
              <span className="sr-only">Sorrend</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as "" | "nev")} data-testid="sort" className={SELECT}>
                <option value="">Méret</option>
                <option value="nev">Név</option>
              </select>
              <span className="pointer-events-none absolute right-3 text-xs text-muted-foreground" aria-hidden>▾</span>
            </label>
          </div>
          <label className="relative flex items-center">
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
        </div>
        <ul data-scroll className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto overscroll-contain p-3" data-testid="car-gear-list">
          {shown.map((it) => (
            <GearCard key={it.id} item={it} gear={it.gear ?? { pictureId: null, container: false, size: null }} on={picked.has(it.id)} onToggle={() => toggle(it.id)} />
          ))}
          {!shown.length && (
            <li className="px-2 py-6 text-center text-sm text-muted-foreground">
              {tab === "minden" ? "Itt most nincs más cucc." : "Nincs ilyen cucc a koncert listáján."}
            </li>
          )}
        </ul>
        <div className="flex justify-end gap-2 border-t px-4 py-3">
          <Button
            type="button"
            size="lg"
            disabled={picked.size === 0}
            onClick={() => {
              onConfirm([...picked]);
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
