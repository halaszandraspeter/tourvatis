"use client";

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";
import { Check, Loader2 } from "lucide-react";
import type { FormAction } from "@/components/form";
import { cn } from "@/lib/utils";

/** Fired (bubbling) by inputs whose value changes without a DOM input event, e.g. picking an address. */
export const AUTOSAVE_EVENT = "tv-autosave";

const TYPING_DELAY_MS = 1200;
const CHOICE_DELAY_MS = 150;

/**
 * A form without a save button: choices (selects, checkboxes, dates) save at once, typing saves
 * after a pause or when the field is left. Without JavaScript a plain submit button is shown.
 */
export function AutoSaveForm({ action, children, className }: { action: FormAction; children: ReactNode; className?: string }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const scheduled = useRef(false);

  const schedule = (ms: number) => {
    clearTimeout(timer.current);
    scheduled.current = true;
    timer.current = setTimeout(() => {
      scheduled.current = false;
      ref.current?.requestSubmit();
    }, ms);
  };

  useEffect(() => {
    const form = ref.current;
    if (!form) return;
    const onPicked = () => schedule(CHOICE_DELAY_MS);
    form.addEventListener(AUTOSAVE_EVENT, onPicked);
    return () => {
      form.removeEventListener(AUTOSAVE_EVENT, onPicked);
      clearTimeout(timer.current);
    };
  }, []);

  return (
    <form
      ref={ref}
      action={formAction}
      className={cn("flex flex-col gap-4", className)}
      onSubmit={(e) => {
        // Dispatch the action ourselves: a <form action> submission makes React reset the
        // uncontrolled fields afterwards, which would undo choices and swallow typing in progress.
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
      onChange={(e) => {
        const t = e.target as HTMLElement;
        const typing =
          t instanceof HTMLTextAreaElement ||
          (t instanceof HTMLInputElement && ["text", "number", "search", "tel", "email", "url"].includes(t.type));
        schedule(typing ? TYPING_DELAY_MS : CHOICE_DELAY_MS);
      }}
      onBlur={() => {
        // Leaving a field saves what was typed right away.
        if (scheduled.current) schedule(0);
      }}
      onKeyDown={(e) => {
        // Enter in a text field saves instead of waiting.
        if (e.key === "Enter" && e.target instanceof HTMLInputElement && !e.defaultPrevented) {
          e.preventDefault();
          schedule(0);
        }
      }}
    >
      {children}
      <div className="flex min-h-5 items-center gap-1.5 text-sm" aria-live="polite">
        {pending ? (
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Mentés…
          </span>
        ) : state?.error ? (
          <span role="alert" className="text-destructive">{state.error}</span>
        ) : state?.ok ? (
          <span className="flex items-center gap-1 text-emerald-700">
            <Check className="size-4" /> Mentve
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">A változások maguktól mentődnek.</span>
        )}
      </div>
      <noscript>
        <button type="submit" className="self-start rounded-lg border px-3 py-1.5 text-sm">Mentés</button>
      </noscript>
    </form>
  );
}
