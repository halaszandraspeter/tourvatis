import { stepAccent } from "@/lib/phase";
import { iconOf } from "@/lib/step-visual";
import { activeSteps, outboundMove, returnMove, type ComputedStep } from "@/lib/timeline";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";

type Key = { id: string; label: string; step: ComputedStep; t: Date };

/** The handful of times everyone asks about, in day order (like the header of a tour day sheet). */
function keys(steps: ComputedStep[]): Key[] {
  const act = activeSteps(steps);
  const out = outboundMove(steps);
  const back = returnMove(steps);
  const gather = act.find((s) => s.moveType === "gather");
  const disperse = [...act].reverse().find((s) => s.moveType === "disperse");
  const show = act.find((s) => s.kind === "show");
  const soundcheck = act.find((s) => s.kind === "soundcheck");
  const teardown = show && act.slice(act.indexOf(show) + 1).find((s) => s.kind === "pack");
  const list: (Key | null)[] = [
    gather?.start ? { id: "gather", label: "Gyülekező", step: gather, t: gather.start } : null,
    out?.start ? { id: "out", label: "Indulás", step: out, t: out.start } : null,
    out?.end ? { id: "arrive", label: "Érkezés", step: out, t: out.end } : null,
    soundcheck?.start ? { id: "soundcheck", label: "Hangpróba", step: soundcheck, t: soundcheck.start } : null,
    show?.start ? { id: "show", label: "Koncert", step: show, t: show.start } : null,
    teardown?.start ? { id: "teardown", label: "Bontás", step: teardown, t: teardown.start } : null,
    back?.end ? { id: "back", label: "Visszaérés", step: back, t: back.end } : null,
    disperse?.start ? { id: "disperse", label: "Hazaindulás", step: disperse, t: disperse.start } : null,
  ];
  return list.filter((k): k is Key => k !== null);
}

export function KeyTimes({ steps, className }: { steps: ComputedStep[]; className?: string }) {
  const items = keys(steps);
  if (items.length < 2) return null;
  return (
    <ol className={cn("flex flex-wrap gap-1.5", className)} data-testid="key-times" aria-label="Fő időpontok">
      {items.map((k) => {
        const a = stepAccent(k.step);
        const Icon = iconOf(k.step);
        const show = k.id === "show";
        return (
          <li key={k.id} className={cn("flex min-w-[5.5rem] flex-col rounded-lg border px-2.5 py-1.5", show ? cn(a.border, a.soft, "border-2") : "bg-card")}>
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
