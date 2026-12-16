"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A button that opens a popup (native <dialog>: focus trap, Esc to close, works on phones).
 * Closes by itself when a form inside saves successfully (ActionForm's "action-ok" event).
 */
export function Modal({
  label,
  icon,
  title,
  children,
  variant = "outline",
  testId,
  className,
}: {
  label: string;
  icon?: ReactNode;
  title: string;
  children: ReactNode;
  variant?: "default" | "outline" | "ghost";
  testId?: string;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const done = () => d.close();
    d.addEventListener("action-ok", done);
    return () => d.removeEventListener("action-ok", done);
  }, []);
  return (
    <>
      <Button type="button" variant={variant} className={className} onClick={() => dialog.current?.showModal()} data-testid={testId}>
        {icon}
        {label}
      </Button>
      <dialog
        ref={dialog}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current?.close();
        }}
        className={cn(
          "m-auto w-[min(32rem,calc(100vw-1.5rem))] rounded-2xl border bg-card p-0 text-card-foreground shadow-xl backdrop:bg-black/60",
        )}
        data-testid={testId ? `${testId}-dialog` : undefined}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-card px-4 py-3">
          <h2 className="font-semibold">{title}</h2>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Bezárás" onClick={() => dialog.current?.close()}>
            <X />
          </Button>
        </div>
        <div className="max-h-[75vh] overflow-y-auto p-4">{children}</div>
      </dialog>
    </>
  );
}
