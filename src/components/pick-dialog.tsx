"use client";

import { useState, type ReactNode } from "react";
import { DIALOG_CLASS, SHEET_BAR, useDialog } from "@/components/use-dialog";
import { Check, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type PickItem = { id: string; label: string; sub?: string | null; avatar?: ReactNode };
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
}: {
  label: string;
  title: string;
  groups: PickGroup[];
  onConfirm: (ids: string[]) => void;
  testId?: string;
  /** a square "+" (for a section's title row); label becomes its accessible name */
  iconOnly?: boolean;
}) {
  const { attach, open, close: closeDialog, onTouchStart, onTouchMove, onTouchEnd } = useDialog();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const shown = groups.filter((g) => g.items.length > 0);
  if (!shown.length) return null;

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
        <div data-scroll className="max-h-[60vh] overflow-y-auto overscroll-contain px-2 py-2 max-sm:max-h-[50dvh]">
          {shown.map((g) => (
            <div key={g.title} className="mb-2">
              <div className="px-2 py-1 text-xs font-medium text-muted-foreground uppercase">{g.title}</div>
              <ul className="flex flex-col">
                {g.items.map((it) => {
                  const on = picked.has(it.id);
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
          <Button type="button" variant="ghost" onClick={() => close()}>
            Mégse
          </Button>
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
