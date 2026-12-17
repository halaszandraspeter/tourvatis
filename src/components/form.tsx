"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export type ActionResult = { error?: string; ok?: boolean } | undefined;
export type FormAction = (prev: ActionResult, formData: FormData) => Promise<ActionResult>;

/** A form bound to a Server Action that returns `{ error }` or redirects on success. */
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
  // Tell a surrounding <Modal> that the save went through, so it can close.
  useEffect(() => {
    if (state?.ok) form.current?.dispatchEvent(new CustomEvent("action-ok", { bubbles: true }));
  }, [state]);
  return (
    <form ref={form} action={formAction} className={cn("flex flex-col gap-4", className)}>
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
          <SubmitButton>{submitLabel}</SubmitButton>
        </div>
      ) : (
        <div className="flex justify-end">
          <SubmitButton>{submitLabel}</SubmitButton>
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
}: {
  children: ReactNode;
  variant?: "default" | "destructive" | "outline";
  className?: string;
  /** accessible name, for a button that shows only an icon on some screens */
  label?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="lg" variant={variant} disabled={pending} className={cn("self-start min-w-28", className)} aria-label={label} title={label}>
      {pending ? "…" : children}
    </Button>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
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
