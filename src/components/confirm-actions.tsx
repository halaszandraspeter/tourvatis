"use client";

import { ButtonLabel } from "@/components/busy";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/modal";
import { closeAllPopups, useDialog } from "@/components/use-dialog";
import type { FormAction } from "@/components/form";

/** Delete button that asks first in a popup; safe to place inside another form. */
export function DeleteButton({
  action,
  id,
  name,
  redirectTo,
  testId = "delete",
}: {
  action: FormAction;
  id: string;
  name: string;
  /** where to go afterwards; replaces the current page in the history so "back" skips it */
  redirectTo?: string;
  testId?: string;
}) {
  const dialog = useDialog();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <span className="flex flex-col gap-1">
        <Button type="button" variant="outline" size="lg" className="relative self-start text-destructive hover:text-destructive" onClick={dialog.open} disabled={pending} aria-busy={pending} data-testid={testId}>
          <ButtonLabel pending={pending}>
            <Trash2 /> Törlés
          </ButtonLabel>
        </Button>
        {error && (
          <span role="alert" className="max-w-56 text-xs text-destructive">
            {error}
          </span>
        )}
      </span>
      <ConfirmDialog
        dialog={dialog}
        title="Biztosan törlöd?"
        confirmLabel="Igen, törlöm"
        destructive
        testId={`${testId}-confirm`}
        onConfirm={() =>
          // Leave this and any surrounding popup first, so "back" after deleting doesn't come here.
          closeAllPopups(() =>
            start(async () => {
              const fd = new FormData();
              fd.set("id", id);
              const res = await action(undefined, fd);
              if (res?.error) setError(res.error);
              else if (res?.ok && redirectTo) router.replace(redirectTo);
            }),
          )
        }
      >
        A(z) <strong>{name}</strong> végleg törlődik. Ezt nem lehet visszavonni.
      </ConfirmDialog>
    </>
  );
}

/**
 * Asks before a form is saved when a condition holds (checked on submit). Place it inside the
 * form; it intercepts the submit, shows the popup, and submits for real when confirmed.
 */
export function ConfirmOnSubmit({
  field,
  value,
  title,
  confirmLabel,
  children,
  testId,
}: {
  /** ask first when the form's `field` is `value` at submit time */
  field: string;
  value: string;
  title: string;
  confirmLabel: string;
  children: ReactNode;
  testId?: string;
}) {
  const dialog = useDialog();
  const { open } = dialog;
  const anchor = useRef<HTMLSpanElement>(null);
  const confirmed = useRef(false);
  useEffect(() => {
    const form = anchor.current?.closest("form");
    if (!form) return;
    const onSubmit = (e: SubmitEvent) => {
      if (confirmed.current) {
        confirmed.current = false;
        return;
      }
      if (new FormData(form).get(field) === value) {
        e.preventDefault();
        e.stopImmediatePropagation();
        e.stopPropagation();
        open();
      }
    };
    form.addEventListener("submit", onSubmit);
    return () => form.removeEventListener("submit", onSubmit);
  }, [open, field, value]);
  return (
    <span ref={anchor} className="contents">
      <ConfirmDialog
        dialog={dialog}
        title={title}
        confirmLabel={confirmLabel}
        testId={testId}
        onConfirm={() =>
          dialog.close(() => {
            confirmed.current = true;
            anchor.current?.closest("form")?.requestSubmit();
          })
        }
      >
        {children}
      </ConfirmDialog>
    </span>
  );
}
