"use client";

import { ButtonLabel } from "@/components/busy";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export type ActionResult = { error?: string; ok?: boolean } | undefined;
export type FormAction = (prev: ActionResult, formData: FormData) => Promise<ActionResult>;

/**
 * Whether a form can be saved: every required / constrained field is valid (fields inside a closed
 * popup don't count: those are drafts of the popup), and no part is marked as not ready yet —
 * a disabled fieldset (e.g. the event form before a venue is chosen), an empty date + time
 * (`data-datetime-empty`) or anything a component marks with `data-invalid`.
 */
export function formReady(f: HTMLFormElement) {
  if (f.querySelector("fieldset:disabled, [data-datetime-empty], [data-invalid]")) return false;
  return [...f.elements].every((el) => {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return true;
    if (el.closest("dialog:not([open])")) return true;
    return el.checkValidity();
  });
}

/** Follows a form's readiness as it is filled in (typing, picking, fields appearing / enabling). */
function useFormReady(form: React.RefObject<HTMLFormElement | null>) {
  const [ready, setReady] = useState(true);
  useEffect(() => {
    const f = form.current;
    if (!f) return;
    const check = () => setReady(formReady(f));
    check();
    f.addEventListener("input", check);
    f.addEventListener("change", check);
    // A form in a popup: fields count once it is open (see formReady), so check again on first touch.
    f.addEventListener("focusin", check);
    const obs = new MutationObserver(check);
    obs.observe(f, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled", "data-datetime-empty", "data-invalid", "required", "value"] });
    return () => {
      f.removeEventListener("input", check);
      f.removeEventListener("change", check);
      f.removeEventListener("focusin", check);
      obs.disconnect();
    };
  }, [form]);
  return ready;
}

/**
 * A form bound to a Server Action that returns `{ error }` or redirects on success.
 * Its save button stays muted until the form is complete (see formReady); Enter can't submit it early either.
 */
export function ActionForm({
  action,
  children,
  className,
  submitLabel = "Mentés",
  footer,
  note,
}: {
  action: FormAction;
  children: ReactNode;
  className?: string;
  submitLabel?: string;
  /** shown on the left of the save button, e.g. a delete button */
  footer?: ReactNode;
  /** a hint between its own line and the buttons */
  note?: ReactNode;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const form = useRef<HTMLFormElement>(null);
  const ready = useFormReady(form);
  // Tell a surrounding <Modal> that the save went through, so it can close.
  useEffect(() => {
    if (state?.ok) form.current?.dispatchEvent(new CustomEvent("action-ok", { bubbles: true }));
  }, [state]);
  return (
    <form
      ref={form}
      action={formAction}
      onSubmit={(e) => {
        // Enter in a field (or a stale button state): stop, and let the browser point at what's missing.
        if (!formReady(e.currentTarget)) {
          e.preventDefault();
          e.currentTarget.reportValidity();
        }
      }}
      className={cn("flex flex-col gap-4", className)}
    >
      {children}
      {state?.error && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state?.ok && <p className="text-sm text-emerald-700">Mentve ✓</p>}
      {note && <p className="border-t pt-4 text-sm text-muted-foreground" data-testid="form-note">{note}</p>}
      {footer ? (
        <div className="flex items-center justify-between gap-2 border-t pt-4">
          {footer}
          <SubmitButton disabled={!ready}>{submitLabel}</SubmitButton>
        </div>
      ) : (
        <div className="flex justify-end">
          <SubmitButton disabled={!ready}>{submitLabel}</SubmitButton>
        </div>
      )}
    </form>
  );
}

/**
 * The page title as the name field: a back arrow and the name in title size, editable in place
 * (no separate "Név" label). Put it first inside the form, instead of a page header.
 */
export function TitleField({ back, name = "name", defaultValue, placeholder }: { back: string; name?: string; defaultValue?: string; placeholder?: string }) {
  return (
    <div className="flex items-center gap-2">
      <Link href={back} className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Vissza">
        <ChevronLeft />
      </Link>
      <input
        id={name}
        name={name}
        defaultValue={defaultValue}
        placeholder={placeholder}
        required
        aria-label="Név"
        autoComplete="off"
        data-testid="title-field"
        className="h-11 min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 text-xl font-bold tracking-tight outline-none placeholder:font-semibold placeholder:text-muted-foreground/60 hover:border-input focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:hover:bg-input/30"
      />
    </div>
  );
}

export function SubmitButton({
  children,
  variant,
  className,
  label,
  disabled,
}: {
  children: ReactNode;
  /** e.g. until the form is complete */
  disabled?: boolean;
  variant?: "default" | "destructive" | "outline";
  className?: string;
  /** accessible name, for a button that shows only an icon on some screens */
  label?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="lg" variant={variant} disabled={pending || disabled} className={cn("relative self-start min-w-28", className)} aria-label={label} title={label} aria-busy={pending}>
      <ButtonLabel pending={pending}>{children}</ButtonLabel>
    </Button>
  );
}

/** Red star after a mandatory field's label (everything without one is optional). */
export function RequiredMark() {
  return (
    <span className="text-red-500" aria-hidden title="Kötelező">
      *
    </span>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  required,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: ReactNode;
  /** mandatory: a red star after the label */
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor}>
        {label}
        {required && <RequiredMark />}
        {required && <span className="sr-only">(kötelező)</span>}
      </Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-8 w-full rounded-lg border border-input bg-transparent px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30",
        className,
      )}
      {...props}
    />
  );
}

/** Delete button with a confirm() prompt, bound to a Server Action taking `id`. */
export function DeleteForm({
  action,
  id,
  confirmText = "Biztosan törlöd?",
}: {
  action: FormAction;
  id: string;
  confirmText?: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (!confirm(confirmText)) e.preventDefault();
      }}
      className="flex flex-col gap-2"
    >
      <input type="hidden" name="id" value={id} />
      {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
      <SubmitButton variant="destructive">Törlés</SubmitButton>
    </form>
  );
}
