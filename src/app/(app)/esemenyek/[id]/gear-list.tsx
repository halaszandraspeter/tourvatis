"use client";

import { PAGE_SECTION, SECTION_HEAD, SectionTitle } from "@/components/section-title";
import { useState, useTransition } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, ChevronDown, Circle, Package, Trash2 } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { ConfirmDialog } from "@/components/modal";
import { useDialog } from "@/components/use-dialog";
import { AddNeed, type Addable, type GearTemplateChoice } from "./add-need";
import { GearPicture } from "@/components/gear-picture";
import { RemoveCorner } from "@/components/remove-corner";
import { Button } from "@/components/ui/button";
import type { BundleSize } from "@/db/schema";
import { ACCENTS, type AccentKey } from "@/lib/colors";
import { cn } from "@/lib/utils";
import { needAction } from "../actions";
import { groupSame } from "@/lib/gear-tree";

type Need = {
  bundleId: string;
  name: string;
  size?: BundleSize | null;
  pictureId?: string | null;
  carPlate: string | null;
  carColor: AccentKey | null;
  broughtBy: string | null;
  container?: boolean;
  /** a container's items */
  items: { id: string; name: string; pictureId: string | null }[];
};

/** The event's gear list ("what we need"), with where each piece is packed on the way there. */
export function GearList({
  eventId,
  needs,
  addable,
  templates,
  people,
  hasGearMove,
  duplicates = [],
}: {
  eventId: string;
  needs: Need[];
  addable: Addable[];
  templates: GearTemplateChoice[];
  people: { id: string; name: string }[];
  hasGearMove: boolean;
  /** items the list brings more than once */
  duplicates?: { name: string; sources: string[] }[];
}) {
  const [pending, start] = useTransition();
  const run = (fields: Record<string, string>) => {
    const fd = new FormData();
    fd.set("eventId", eventId);
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    start(() => needAction(fd));
  };
  const packed = needs.filter((n) => n.carPlate || n.broughtBy).length;
  const clearDialog = useDialog();

  return (
    <section className={PAGE_SECTION} data-testid="gear-list">
      {/* Title, how much is packed, then the list's actions on the right. */}
      <div className={SECTION_HEAD}>
        <SectionTitle icon={Package} color="amber" size="lg">Cuccok</SectionTitle>
        {needs.length > 0 && (
          <span
            className={cn(
              "shrink-0 rounded-full px-2.5 py-1 text-sm font-medium tabular-nums",
              packed === needs.length
                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
            )}
            data-testid="need-count"
          >
            {packed}/{needs.length}
            <span className="max-sm:sr-only"> beosztva</span>
          </span>
        )}
        {pending && <span className="text-xs text-muted-foreground">Mentés…</span>}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {needs.length > 0 && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                className="size-11 text-red-600 hover:bg-red-500/10 hover:text-red-600 dark:text-red-400 [&_svg]:size-5"
                onClick={clearDialog.open}
                aria-label="Lista törlése"
                title="Lista törlése"
                data-testid="need-clear"
              >
                <Trash2 />
              </Button>
              <ConfirmDialog
                dialog={clearDialog}
                title="Törlöd a listát?"
                confirmLabel="Igen, törlöm"
                destructive
                testId="need-clear-confirm"
                onConfirm={() => {
                  clearDialog.close();
                  run({ op: "clear" });
                }}
              >
                <p>Biztosan törlöd a szükséges cuccok listáját?</p>
                <p className="mt-2 text-muted-foreground">A cuccok megmaradnak; lista nélkül a beosztásnál minden cucc megjelenik.</p>
              </ConfirmDialog>
            </>
          )}
          <AddNeed
            addable={addable}
            templates={templates}
            people={people}
            onTemplate={(id) => run({ op: "template", gearTemplateId: id })}
            onGear={(ids) => run({ op: "addMany", bundleIds: ids.join(",") })}
          />
        </div>
      </div>
      {duplicates.length > 0 && (
        <div role="alert" data-testid="need-duplicates" className="mb-2 flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Többször szerepel: {duplicates.map((d) => `${d.name} (${d.sources.join(" + ")})`).join(", ")}
          </span>
        </div>
      )}
      {!hasGearMove && (
        <p className="mb-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-200" data-testid="no-gear-move">
          A menetrendben nincs olyan utazás, ami cuccot visz, ezért nincs hova beosztani. A Menetrend szerkesztésében adj hozzá egy utazást, ami nem otthonról indul és nem haza megy (pl. Próbaterem → Helyszín).
        </p>
      )}
      {needs.length === 0 ? (
        <p className="mb-2 text-sm text-muted-foreground">
          Nincs cucc lista, ezért minden cucc megjelenik a beosztásnál. A + gombbal adhatsz hozzá sablont vagy cuccokat, ha csak a szükségeseket akarod látni.
        </p>
      ) : (
        <ul className="mb-2 flex flex-col gap-2">
          {needs.map((n) => (
            <NeedRow key={n.bundleId} n={n} onRemove={() => run({ op: "remove", bundleId: n.bundleId })} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** One piece of the list. A container opens on tap to show what is in it, like on the gear page. */
function NeedRow({ n, onRemove }: { n: Need; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  const a = n.carColor ? ACCENTS[n.carColor] : null;
  const packed = Boolean(n.carPlate || n.broughtBy);
  const body = (
    <>
      <GearPicture pictureId={n.pictureId ?? null} name={n.name} kind={n.container ? "container" : "item"} size={n.size ?? null} className="size-16" />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-base font-medium">{n.name}</span>
          {n.container && (
            <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-700 tabular-nums dark:text-amber-300" aria-label={`${n.items.length} tárgy van benne`}>
              {n.items.length}
            </span>
          )}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-sm">
          {packed ? (
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-label="Beosztva" />
          ) : (
            <Circle className="size-4 shrink-0 text-amber-500" aria-label="Még nincs autóban" />
          )}
          {n.carPlate && a ? (
            <span className={cn("truncate rounded px-1.5 font-mono text-xs", a.soft, a.text)}>{n.carPlate}</span>
          ) : n.broughtBy ? (
            <span className="truncate text-xs text-muted-foreground">{n.broughtBy} hozza</span>
          ) : (
            <span className="truncate text-xs text-amber-800 dark:text-amber-400">nincs autóban</span>
          )}
        </span>
      </span>
      {n.container && <ChevronDown className={cn("size-5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />}
    </>
  );
  return (
    <li className="relative overflow-hidden rounded-xl border bg-card shadow-sm" data-need={n.name}>
      {n.container ? (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex w-full min-w-0 items-center gap-3 p-2 pr-14 text-left hover:bg-muted/40"
          data-testid="need-open"
        >
          {body}
        </button>
      ) : (
        <div className="flex min-w-0 items-center gap-3 p-2 pr-14">{body}</div>
      )}
      {open && (
        <ul className="flex flex-wrap gap-1.5 border-t bg-muted/30 px-3 py-2.5" data-testid="need-inside">
          {groupSame(n.items).map(({ item: it, count }) => (
            <li key={it.id}>
              <Link href={`/cuccok/${it.id}`} className="inline-flex items-center gap-2 rounded-full border bg-background py-1 pr-3.5 pl-1 text-base hover:bg-muted">
                <Avatar kind="bundle" name={it.name} pictureId={it.pictureId} size="md" className="rounded-full" /> {it.name}
                {count > 1 && (
                  <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-xs font-semibold text-amber-700 tabular-nums dark:text-amber-300" aria-label={`${count} darab`} data-testid="same-count">
                    {count} db
                  </span>
                )}
              </Link>
            </li>
          ))}
          {!n.items.length && <li className="text-sm text-muted-foreground">Üres csomag.</li>}
        </ul>
      )}
      <RemoveCorner
        label={`${n.name} levétele a listáról`}
        title="Leveszed a listáról?"
        confirmLabel="Igen, leveszem"
        note="A cucc megmarad, csak erre az eseményre nem kell."
        testId="need-remove"
        onConfirm={onRemove}
      >
        Leveszed a(z) <strong>{n.name}</strong> cuccot a szükséges cuccok listájáról?
      </RemoveCorner>
    </li>
  );
}
