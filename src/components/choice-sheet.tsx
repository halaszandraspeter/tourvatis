"use client";

import { useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { DialogFrame } from "@/components/modal";
import { useDialog } from "@/components/use-dialog";
import { cn } from "@/lib/utils";

export type Choice = { value: string; label: string; sub?: string | null; icon?: ReactNode };

/**
 * Pick one option in a popup (same sheet as "+ tárgyak"), posted as a hidden field `name`.
 * The field shows the current choice as a big tappable row.
 */
export function ChoiceSheet({
  name,
  id,
  title,
  choices,
  defaultValue = "",
  onChange,
  testId,
}: {
  name: string;
  id?: string;
  title: string;
  choices: Choice[];
  defaultValue?: string;
  onChange?: (value: string) => void;
  testId?: string;
}) {
  const [value, setValue] = useState(defaultValue);
  const dialog = useDialog();
  const { open, close } = dialog;
  const current = choices.find((c) => c.value === value) ?? choices[0];
  return (
    <>
      <button
        id={id}
        type="button"
        onClick={open}
        className="flex min-h-12 w-full items-center gap-3 rounded-xl border bg-transparent px-3 py-2 text-left hover:bg-muted/50 dark:bg-input/30"
        data-testid={testId}
      >
        {current?.icon}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-base">{current?.label ?? "Válassz…"}</span>
          {current?.sub && <span className="truncate text-xs text-muted-foreground">{current.sub}</span>}
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      <input type="hidden" name={name} value={value} />
      <DialogFrame dialog={dialog} title={title} testId={testId ? `${testId}-sheet` : undefined}>
        <ul data-scroll className="max-h-[60vh] overflow-y-auto overscroll-contain p-2 max-sm:max-h-[55dvh]" role="listbox" aria-label={title}>
          {choices.map((c) => {
            const on = c.value === value;
            return (
              <li key={c.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={on}
                  data-choice={c.label}
                  onClick={() => {
                    setValue(c.value);
                    onChange?.(c.value);
                    close();
                  }}
                  className={cn("flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-muted", on && "bg-primary/10")}
                >
                  {c.icon}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={cn("truncate", on && "font-medium text-primary")}>{c.label}</span>
                    {c.sub && <span className="truncate text-xs text-muted-foreground">{c.sub}</span>}
                  </span>
                  {on && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
                </button>
              </li>
            );
          })}
        </ul>
      </DialogFrame>
    </>
  );
}
