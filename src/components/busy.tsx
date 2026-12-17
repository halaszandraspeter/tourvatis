"use client";

import { useEffect, useId, useSyncExternalStore, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Page-wide "times are being recalculated" flag. A change shows at once (optimistically); only
 * the times that depend on the server's answer turn into a spinner until it arrives.
 */
const pending = new Set<string>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Report a component's pending server change (e.g. its useTransition's isPending). */
export function useReportBusy(busy: boolean) {
  const id = useId();
  useEffect(() => {
    if (!busy) return;
    pending.add(id);
    emit();
    return () => {
      pending.delete(id);
      emit();
    };
  }, [busy, id]);
}

export function useBusy() {
  return useSyncExternalStore(
    subscribe,
    () => pending.size > 0,
    () => false,
  );
}

/**
 * A button's label while its action runs: a spinning circle in the label's place. The label stays
 * (invisible), so the button keeps its size. The button needs `relative`.
 */
export function ButtonLabel({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <>
      <span className={cn("inline-flex items-center gap-1.5", pending && "invisible")}>{children}</span>
      {pending && (
        <span className="absolute inset-0 flex items-center justify-center" role="status" aria-label="Folyamatban…">
          <Loader2 className="size-5 animate-spin" aria-hidden />
        </span>
      )}
    </>
  );
}

/** A time that the server recalculates: a small spinner while that is under way. */
export function LiveTime({ children, className }: { children: ReactNode; className?: string }) {
  const busy = useBusy();
  if (!busy) return <>{children}</>;
  return (
    <span className={cn("inline-flex items-center justify-center", className)} role="status" aria-label="Számolás…" data-testid="time-busy">
      <Loader2 className="size-[1.1em] animate-spin opacity-70" aria-hidden />
    </span>
  );
}
