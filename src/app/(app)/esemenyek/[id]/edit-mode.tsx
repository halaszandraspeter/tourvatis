"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Check, Pencil } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The run sheet's reading / editing switch, done in the browser: both views come with the page,
 * so switching is instant (it used to reload the whole event page from the server). The address
 * keeps ?szerkesztes=1 so a reload stays in the same mode.
 */
const Ctx = createContext<{ editing: boolean; set: (on: boolean) => void }>({ editing: false, set: () => {} });

export function EditModeProvider({ initial, children }: { initial: boolean; children: ReactNode }) {
  const [editing, setEditing] = useState(initial);
  const set = (on: boolean) => {
    setEditing(on);
    const url = new URL(window.location.href);
    if (on) url.searchParams.set("szerkesztes", "1");
    else url.searchParams.delete("szerkesztes");
    window.history.replaceState(window.history.state, "", url);
  };
  return <Ctx.Provider value={{ editing, set }}>{children}</Ctx.Provider>;
}

export function EditOnly({ children }: { children: ReactNode }) {
  return useContext(Ctx).editing ? <>{children}</> : null;
}

export function ViewOnly({ children }: { children: ReactNode }) {
  return useContext(Ctx).editing ? null : <>{children}</>;
}

/** The Szerkesztés / Kész button in the run sheet's title row. */
export function EditToggle({ className }: { className?: string }) {
  const { editing, set } = useContext(Ctx);
  const label = editing ? "Szerkesztés vége" : "Menetrend szerkesztése";
  return (
    <button
      type="button"
      onClick={() => set(!editing)}
      className={cn(buttonVariants({ variant: editing ? "default" : "outline", size: "lg" }), className)}
      aria-pressed={editing}
      aria-label={label}
      title={label}
      data-testid="timeline-edit-toggle"
    >
      {editing ? <Check /> : <Pencil />}
      <span className="max-sm:sr-only">{editing ? "Kész" : "Szerkesztés"}</span>
    </button>
  );
}

/** A text link that switches to editing (e.g. "Cím megadása a menetrendben"). */
export function StartEditing({ children, className }: { children: ReactNode; className?: string }) {
  const { set } = useContext(Ctx);
  return (
    <button type="button" onClick={() => set(true)} className={className}>
      {children}
    </button>
  );
}
