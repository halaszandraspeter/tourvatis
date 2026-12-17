"use client";

import { useState } from "react";
import { Check, ChevronLeft, LayoutList, Package, Plus } from "lucide-react";
import { GearFilters, useGearFilter } from "@/components/gear-filters";
import { Avatar } from "@/components/avatar";
import { DialogFrame } from "@/components/modal";
import { SizeBadge } from "@/components/size-badge";
import { Button } from "@/components/ui/button";
import { useDialog } from "@/components/use-dialog";
import type { BundleSize } from "@/db/schema";
import { cn } from "@/lib/utils";

export type Addable = {
  id: string;
  name: string;
  kind: "item" | "container";
  size: BundleSize | null;
  pictureId: string | null;
  home: "practice_room" | "person_home";
  homePersonId: string | null;
  homePerson: string | null;
  /** null = közös */
  ownerId: string | null;
};
export type GearTemplateChoice = { id: string; name: string; n: number };

type Step = "choose" | "template" | "gear";

/**
 * The gear list's "+": first what to add (a gear template or single pieces of gear) — tapping one
 * goes straight on — then the choice itself. A template is added with one tap; pieces of gear are
 * ticked (with type / place / name filters) and added together.
 */
export function AddNeed({
  addable,
  templates,
  onTemplate,
  onGear,
  people,
}: {
  addable: Addable[];
  /** names for the place / owner filters */
  people: { id: string; name: string }[];
  templates: GearTemplateChoice[];
  onTemplate: (id: string) => void;
  onGear: (ids: string[]) => void;
}) {
  const dialog = useDialog();
  const [step, setStep] = useState<Step>("choose");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const f = useGearFilter();
  const shown = addable.filter(f.match);
  const ownerName = new Map(people.map((p) => [p.id, p.name]));

  const open = () => {
    setStep("choose");
    setPicked(new Set());
    f.reset();
    dialog.open();
  };
  const toggle = (id: string) =>
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const tile = "flex min-h-28 flex-col items-center justify-center gap-2 rounded-xl border p-3 text-center hover:bg-muted disabled:opacity-40";
  const title = step === "template" ? "Sablon hozzáadása" : step === "gear" ? "Cuccok hozzáadása" : "Mit adsz a listához?";

  return (
    <>
      <Button type="button" variant="outline" size="icon-lg" className="size-11 [&_svg]:size-5" onClick={open} aria-label="Hozzáadás a listához" title="Hozzáadás a listához" data-testid="need-add">
        <Plus />
      </Button>
      <DialogFrame dialog={dialog} title={title} testId="need-add-sheet" className="sm:w-[min(32rem,calc(100vw-1.5rem))]">
        {step !== "choose" && (
          <button type="button" onClick={() => setStep("choose")} className="flex items-center gap-1 px-3 pt-2 text-sm text-muted-foreground hover:text-foreground">
            <ChevronLeft className="size-4" aria-hidden /> Vissza
          </button>
        )}

        {step === "choose" && (
          <div className="grid grid-cols-2 gap-3 p-4">
            <button type="button" className={tile} onClick={() => setStep("template")} disabled={!templates.length} data-choice="template">
              <span className="flex size-12 items-center justify-center rounded-xl bg-violet-500/15 text-violet-700 dark:text-violet-300">
                <LayoutList className="size-6" aria-hidden />
              </span>
              <span className="font-medium">Sablon</span>
              <span className="text-xs text-muted-foreground">{templates.length ? "egy kész lista egyben" : "még nincs sablon"}</span>
            </button>
            <button type="button" className={tile} onClick={() => setStep("gear")} disabled={!addable.length} data-choice="gear">
              <span className="flex size-12 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300">
                <Package className="size-6" aria-hidden />
              </span>
              <span className="font-medium">Cuccok</span>
              <span className="text-xs text-muted-foreground">{addable.length ? "egyenként választva" : "minden cucc a listán"}</span>
            </button>
          </div>
        )}

        {step === "template" && (
          <ul data-scroll className="max-h-[60vh] overflow-y-auto overscroll-contain p-2 max-sm:max-h-[55dvh]">
            {templates.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  className="flex min-h-14 w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-muted"
                  onClick={() => {
                    dialog.close();
                    onTemplate(t.id);
                  }}
                  data-template={t.name}
                >
                  <LayoutList className="size-5 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden />
                  <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{t.n} cucc</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {step === "gear" && (
          <>
            <GearFilters f={f} gear={addable} people={people} className="border-b px-3 pt-2 pb-3" />
            <ul data-scroll className="max-h-[50vh] overflow-y-auto overscroll-contain p-2 max-sm:max-h-[42dvh]">
              {shown.map((b) => {
                const on = picked.has(b.id);
                return (
                  <li key={b.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(b.id)}
                      className={cn("flex min-h-12 w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-muted", on && "bg-primary/10")}
                      data-gear={b.name}
                    >
                      <Avatar kind={b.kind === "container" ? "container" : "bundle"} name={b.name} pictureId={b.pictureId} size="sm" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate">{b.name}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {b.home === "person_home" ? `${b.homePerson ?? "?"} otthon` : "Próbaterem"} · {b.ownerId ? (ownerName.get(b.ownerId) ?? "?") : "közös"}
                        </span>
                      </span>
                      <SizeBadge size={b.size} />
                      <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-md border", on && "border-primary bg-primary text-primary-foreground")}>
                        {on && <Check className="size-4" />}
                      </span>
                    </button>
                  </li>
                );
              })}
              {!shown.length && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Nincs ilyen cucc.</li>}
            </ul>
            <div className="flex justify-end gap-2 border-t px-4 py-3">
              <Button type="button" variant="ghost" size="lg" onClick={() => dialog.close()}>
                Mégse
              </Button>
              <Button
                type="button"
                size="lg"
                disabled={!picked.size}
                onClick={() => {
                  dialog.close();
                  onGear([...picked]);
                }}
                data-testid="need-add-ok"
              >
                Hozzáadás{picked.size ? ` (${picked.size})` : ""}
              </Button>
            </div>
          </>
        )}
      </DialogFrame>
    </>
  );
}
