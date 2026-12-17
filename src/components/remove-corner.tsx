"use client";

import type { ComponentProps, ReactNode } from "react";
import { X } from "lucide-react";
import { ConfirmDialog } from "@/components/modal";
import { useDialog } from "@/components/use-dialog";

/**
 * The corner X itself, without asking (for removals that are easy to undo, e.g. someone out of a
 * car). Pass type="submit" inside a form.
 */
export function CornerX({ label, className, ...props }: { label: string } & ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className={
        "absolute top-0 right-0 flex size-11 items-center justify-center rounded-bl-xl border-b border-l bg-muted/70 text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive disabled:opacity-50" +
        (className ? ` ${className}` : "")
      }
    >
      <X className="size-5" />
    </button>
  );
}

/**
 * Remove button as a tab in a card's top-right corner (square outer corner, clipped by the
 * card's rounding — like the size badge on pictures), big enough for a thumb. Asks first.
 * The card needs `relative overflow-hidden` and some right padding.
 */
export function RemoveCorner({
  label,
  disabled,
  onConfirm,
  children,
  title = "Kiveszed a csomagból?",
  confirmLabel = "Igen, kiveszem",
  note = "Maga a tárgy megmarad, csak ebből a csomagból kerül ki.",
  testId = "unlink-confirm",
}: {
  label: string;
  disabled?: boolean;
  onConfirm: () => void;
  children: ReactNode;
  title?: string;
  confirmLabel?: string;
  note?: string;
  testId?: string;
}) {
  const dialog = useDialog();
  const { open, close } = dialog;
  return (
    <>
      <CornerX label={label} disabled={disabled} onClick={open} />
      <ConfirmDialog
        dialog={dialog}
        title={title}
        confirmLabel={confirmLabel}
        testId={testId}
        onConfirm={() => {
          close();
          onConfirm();
        }}
      >
        <p>{children}</p>
        {note && <p className="mt-2 text-muted-foreground">{note}</p>}
      </ConfirmDialog>
    </>
  );
}
