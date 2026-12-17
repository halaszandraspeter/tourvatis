"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DIALOG_CLASS, SHEET_BAR, useDialog } from "@/components/use-dialog";
import { cn } from "@/lib/utils";

/** The popup's frame: grab handle on phones, title, X, scrolling body. */
export function DialogFrame({
  dialog,
  title,
  children,
  testId,
  className,
}: {
  dialog: ReturnType<typeof useDialog>;
  title: string;
  children: ReactNode;
  testId?: string;
  className?: string;
}) {
  const { attach, onTouchStart, onTouchMove, onTouchEnd, close } = dialog;
  return (
    <dialog
      ref={attach}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className={cn(DIALOG_CLASS, className)}
      data-testid={testId}
    >
      <div
        className={cn("sticky top-0 z-10 border-b bg-card", SHEET_BAR)}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchCancel={onTouchEnd}
        onTouchEnd={onTouchEnd}
        data-testid="sheet-bar"
      >
        <div className="mx-auto mt-2.5 h-1.5 w-12 rounded-full bg-muted-foreground/40 sm:hidden" aria-hidden />
        <div className="flex items-center justify-between px-4 py-3">
          <h2 className="font-semibold">{title}</h2>
          {/* Phones close by swiping the bar down (or back); the X is for bigger screens. */}
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Bezárás" onClick={() => close()} className="max-sm:hidden">
            <X />
          </Button>
        </div>
      </div>
      {children}
    </dialog>
  );
}

/**
 * A button that opens a popup. Closes by itself when a form inside saves successfully
 * (ActionForm's "action-ok" event); back button and swipe-down close it on phones.
 */
export function Modal({
  label,
  icon,
  title,
  children,
  variant = "outline",
  testId,
  className,
  iconOnly,
}: {
  label: string;
  icon?: ReactNode;
  /** show only the icon (label becomes the accessible name) */
  iconOnly?: boolean;
  title: string;
  children: ReactNode;
  variant?: "default" | "outline" | "ghost";
  testId?: string;
  className?: string;
}) {
  const dialog = useDialog();
  const { element, close } = dialog;
  useEffect(() => {
    const d = element();
    if (!d) return;
    const done = () => close();
    d.addEventListener("action-ok", done);
    return () => d.removeEventListener("action-ok", done);
  }, [element, close]);
  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={iconOnly ? "icon-lg" : "default"}
        className={className}
        onClick={dialog.open}
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? label : undefined}
        data-testid={testId}
      >
        {icon}
        {!iconOnly && label}
      </Button>
      <DialogFrame dialog={dialog} title={title} testId={testId ? `${testId}-dialog` : undefined}>
        <div data-scroll className="max-h-[75vh] overflow-y-auto overscroll-contain p-4 max-sm:max-h-[60dvh]">
          {children}
        </div>
      </DialogFrame>
    </>
  );
}

/**
 * "Are you sure?" popup, opened from code. Renders its own <dialog>, so it may sit inside a
 * form without nesting forms.
 */
export function ConfirmDialog({
  dialog,
  title,
  children,
  confirmLabel,
  destructive,
  onConfirm,
  testId,
}: {
  dialog: ReturnType<typeof useDialog>;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  testId?: string;
}) {
  return (
    <DialogFrame dialog={dialog} title={title} testId={testId} className="sm:w-[min(26rem,calc(100vw-1.5rem))]">
      <div className="p-4 text-sm leading-relaxed">{children}</div>
      <div className="flex justify-end gap-2 border-t px-4 py-3">
        <Button type="button" variant="ghost" onClick={() => dialog.close()}>
          Mégse
        </Button>
        <Button type="button" variant={destructive ? "destructive" : "default"} onClick={onConfirm} data-testid={testId ? `${testId}-ok` : undefined}>
          {confirmLabel}
        </Button>
      </div>
    </DialogFrame>
  );
}
