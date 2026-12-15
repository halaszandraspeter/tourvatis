import { Pin, PinOff, Trash2 } from "lucide-react";
import { ActionForm, Field } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Time24 } from "@/components/datetime24";
import { skipReasonLabel } from "@/lib/labels";
import { isDrive, type ComputedStep } from "@/lib/timeline";
import { formatDuration, formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { phaseAccent } from "@/lib/phase";
import { deleteStep, unpinStep, updateStep } from "../actions";

export function StepRow({ step, warning }: { step: ComputedStep; warning?: string }) {
  const skipped = step.skipReason !== null;
  const shown = step.start ? formatTime(step.start) : "";
  const isShow = step.kind === "show";
  const a = phaseAccent(step.kind);

  return (
    <li>
      <details className={cn("group overflow-hidden rounded-xl border open:bg-muted/30", isShow && !skipped && cn(a.border, a.soft))}>
        <summary
          className={cn(
            "flex cursor-pointer list-none items-center gap-3 px-3 py-2.5",
            isShow && "font-semibold",
            skipped && "text-muted-foreground",
          )}
        >
          <span className={cn("-my-2.5 -ml-3 w-1.5 self-stretch", skipped ? "bg-muted" : a.dot)} aria-hidden />
          <span className={cn("w-12 shrink-0 font-mono tabular-nums", skipped && "line-through", isShow && !skipped && a.text)}>{shown || "–"}</span>
          <span className={cn("flex-1", skipped && "line-through")}>{step.label}</span>
          {step.pinnedAt && !skipped && <Pin className="size-4 text-orange-600 dark:text-orange-400" aria-label="Kézzel rögzítve" />}
          <span className="shrink-0 text-sm text-muted-foreground">
            {skipped ? skipReasonLabel[step.skipReason!] : step.effectiveMin > 0 ? formatDuration(step.effectiveMin) : ""}
          </span>
        </summary>
        {warning && <p className="px-3 pb-2 text-sm text-amber-800 dark:text-amber-400">{warning}</p>}
        {isDrive(step.kind) && !skipped && (
          <p className="px-3 pb-2 text-xs text-muted-foreground">
            {step.driveComputed ? "Google szerint" : "Becslés (még nincs számolt menetidő):"} {step.baseMin} perc
            {step.bufferMin > 0 && ` + ${step.bufferMin} perc ráhagyás`}, 5 percre kerekítve.
          </p>
        )}
        <div className="flex flex-col gap-3 border-t px-3 py-3">
          <ActionForm action={updateStep}>
            <input type="hidden" name="id" value={step.id} />
            <input type="hidden" name="shownTime" value={shown} />
            <input type="hidden" name="computedStart" value={step.start?.toISOString() ?? ""} />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field
                label="Kezdés"
                htmlFor={`time-${step.id}`}
                hint={isShow ? "Az esemény adatainál módosítható." : "Átírva rögzül."}
              >
                <Time24 id={`time-${step.id}`} name="time" defaultValue={shown} disabled={isShow || skipped} />
              </Field>
              <Field label={isDrive(step.kind) ? "Becsült menetidő (ha nincs számolt)" : "Időtartam (perc)"} htmlFor={`dur-${step.id}`}>
                <Input id={`dur-${step.id}`} name="durationMin" type="number" min={0} defaultValue={step.durationMin} />
              </Field>
              {isDrive(step.kind) && (
                <Field label="Ráhagyás (perc)" htmlFor={`buf-${step.id}`}>
                  <Input id={`buf-${step.id}`} name="bufferMin" type="number" min={0} defaultValue={step.bufferMin} />
                </Field>
              )}
            </div>
            <Field label="Név" htmlFor={`label-${step.id}`}>
              <Input id={`label-${step.id}`} name="label" defaultValue={step.label} />
            </Field>
            {!isShow && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="skipped" defaultChecked={step.skipped} className="size-4" />
                Kihagyás ezen a napon
              </label>
            )}
          </ActionForm>
          <div className="flex gap-2">
            {step.pinnedAt && (
              <form action={unpinStep}>
                <input type="hidden" name="id" value={step.id} />
                <Button type="submit" variant="outline">
                  <PinOff /> Rögzítés feloldása
                </Button>
              </form>
            )}
            {!isShow && (
              <form action={deleteStep}>
                <input type="hidden" name="id" value={step.id} />
                <Button type="submit" variant="ghost" className="text-destructive">
                  <Trash2 /> Lépés törlése
                </Button>
              </form>
            )}
          </div>
        </div>
      </details>
    </li>
  );
}
