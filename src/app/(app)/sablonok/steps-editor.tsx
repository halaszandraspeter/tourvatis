"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { NativeSelect } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { stepKindLabel, stepKinds, type StepKind } from "@/lib/labels";
import { computeTimeline, isDrive } from "@/lib/timeline";
import { formatTime, parseLocalDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { phaseAccent } from "@/lib/phase";
import { stepIcon } from "@/lib/step-visual";

export type EditorStep = { kind: StepKind; label: string; durationMin: number; bufferMin: number };
type Row = EditorStep & { key: number };

let nextKey = 0;
const withKey = (s: EditorStep): Row => ({ ...s, key: nextKey++ });

/** Editable ordered step list; posts as JSON in the hidden `steps` input. */
export function StepsEditor({ initial, endMode }: { initial: EditorStep[]; endMode: "return" | "continue" }) {
  const [rows, setRows] = useState<Row[]>(() => initial.map(withKey));

  const update = (key: number, patch: Partial<EditorStep>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (i: number, d: -1 | 1) =>
    setRows((rs) => {
      const j = i + d;
      if (j < 0 || j >= rs.length) return rs;
      const copy = [...rs];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });

  const preview = useMemo(() => {
    const t = computeTimeline(
      { showStart: parseLocalDateTime("2026-01-10T20:00")!, endMode, preloadStart: null, preloadDurationMin: null },
      rows.map((r) => ({ ...r, id: String(r.key), pinnedAt: null, skipped: false })),
    );
    return new Map(t.steps.map((s) => [s.id, s]));
  }, [rows, endMode]);

  // Only "Egyéb" steps have their own name; the others are named after their type.
  const labelOf = (r: EditorStep) => (r.kind === "custom" ? r.label : stepKindLabel[r.kind]);
  const payload = JSON.stringify(rows.map((r) => ({ kind: r.kind, label: labelOf(r), durationMin: r.durationMin, bufferMin: r.bufferMin })));

  return (
    <div className="flex flex-col gap-2">
      <input type="hidden" name="steps" value={payload} />
      <p className="text-xs text-muted-foreground">
        Előnézet 20:00-s koncertkezdéssel. A „Koncert” lépés a horgony: előtte visszafelé, utána előre számolunk.
      </p>
      <ol className="flex flex-col gap-2">
        {rows.map((r, i) => {
          const p = preview.get(String(r.key));
          const a = phaseAccent(r.kind);
          const Icon = stepIcon[r.kind];
          return (
            <li
              key={r.key}
              className={cn(
                "rounded-xl border p-3",
                r.kind === "show" && cn(a.border, a.soft),
                isDrive(r.kind) && "border-dashed border-sky-300 bg-sky-50/40 dark:border-sky-800 dark:bg-sky-950/20",
              )}
            >
              <div className="flex items-center gap-2">
                <span className="w-12 shrink-0 font-mono text-sm tabular-nums text-muted-foreground">
                  {p?.start ? formatTime(p.start) : "–"}
                </span>
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center",
                    isDrive(r.kind) ? "rounded-full bg-sky-600 text-white" : cn("rounded-lg border", a.soft, a.text, a.border),
                  )}
                  aria-hidden
                >
                  <Icon className="size-4" />
                </span>
                {r.kind === "custom" ? (
                  <Input
                    aria-label="Lépés neve"
                    value={r.label}
                    placeholder="pl. Vacsora"
                    onChange={(e) => update(r.key, { label: e.target.value })}
                    className="flex-1"
                  />
                ) : (
                  <span className={cn("flex-1 truncate", r.kind === "show" && "font-semibold")}>{stepKindLabel[r.kind]}</span>
                )}
                <Button type="button" variant="ghost" size="icon" aria-label="Fel" onClick={() => move(i, -1)} disabled={i === 0}>
                  <ArrowUp />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label="Le" onClick={() => move(i, 1)} disabled={i === rows.length - 1}>
                  <ArrowDown />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Törlés"
                  onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                >
                  <Trash2 />
                </Button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 pl-24 text-sm">
                <NativeSelect
                  aria-label="Típus"
                  value={r.kind}
                  onChange={(e) => {
                    const kind = e.target.value as StepKind;
                    // Switching to "Egyéb" starts from the current type's name, ready to edit.
                    update(r.key, kind === "custom" && r.kind !== "custom" ? { kind, label: stepKindLabel[r.kind] } : { kind });
                  }}
                  className="w-auto"
                >
                  {stepKinds.map((k) => (
                    <option key={k} value={k}>{stepKindLabel[k]}</option>
                  ))}
                </NativeSelect>
                <label className="flex items-center gap-1">
                  <Input
                    type="number"
                    min={0}
                    value={r.durationMin}
                    onChange={(e) => update(r.key, { durationMin: Number(e.target.value) || 0 })}
                    className="w-20"
                  />
                  perc{isDrive(r.kind) && " (becslés)"}
                </label>
                {isDrive(r.kind) && (
                  <label className="flex items-center gap-1">
                    +
                    <Input
                      type="number"
                      min={0}
                      value={r.bufferMin}
                      onChange={(e) => update(r.key, { bufferMin: Number(e.target.value) || 0 })}
                      className="w-20"
                    />
                    perc ráhagyás
                  </label>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <Button
        type="button"
        variant="outline"
        className="self-start"
        onClick={() => setRows((rs) => [...rs, withKey({ kind: "custom", label: "Új lépés", durationMin: 15, bufferMin: 0 })])}
      >
        <Plus /> Lépés hozzáadása
      </Button>
    </div>
  );
}
