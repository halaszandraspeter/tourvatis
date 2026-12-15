import { phaseAccent } from "@/lib/phase";
import { stepIcon } from "@/lib/step-visual";
import type { ComputedStep, StepKind } from "@/lib/timeline";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";

/** The handful of times everyone asks about, in day order (like the header of a tour day sheet). */
const KEYS: { kind: StepKind; label: string; at: "start" | "end" }[] = [
  { kind: "meet", label: "Gyülekező", at: "start" },
  { kind: "drive_out", label: "Indulás", at: "start" },
  { kind: "drive_out", label: "Érkezés", at: "end" },
  { kind: "soundcheck", label: "Hangpróba", at: "start" },
  { kind: "show", label: "Koncert", at: "start" },
  { kind: "load_out", label: "Bontás", at: "start" },
  { kind: "drive_back", label: "Hazaérés", at: "end" },
];

export function KeyTimes({ steps, className }: { steps: ComputedStep[]; className?: string }) {
  const items = KEYS.flatMap((k) => {
    const s = steps.find((x) => x.kind === k.kind && x.skipReason === null && x.start);
    const t = s && (k.at === "start" ? s.start : s.end);
    return t ? [{ ...k, t }] : [];
  });
  if (items.length < 2) return null;
  return (
    <ol className={cn("flex flex-wrap gap-1.5", className)} data-testid="key-times" aria-label="Fő időpontok">
      {items.map((k) => {
        const a = phaseAccent(k.kind);
        const Icon = stepIcon[k.kind];
        const show = k.kind === "show";
        return (
          <li
            key={`${k.kind}-${k.at}`}
            className={cn("flex min-w-[5.5rem] flex-col rounded-lg border px-2.5 py-1.5", show ? cn(a.border, a.soft, "border-2") : "bg-card")}
          >
            <span className={cn("flex min-w-0 items-center gap-1 text-xs", show ? a.text : "text-muted-foreground")}>
              <Icon className="size-3.5 shrink-0" aria-hidden /> {k.label}
            </span>
            <span className={cn("font-mono text-lg leading-tight font-semibold tabular-nums", show && a.text)}>{formatTime(k.t)}</span>
          </li>
        );
      })}
    </ol>
  );
}
