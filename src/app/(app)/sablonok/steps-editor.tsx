"use client";

import { createElement, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, House, Plus, Trash2, Users } from "lucide-react";
import { NativeSelect } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { moveCargoLabel, moveCargos, movePlaceLabel, movePlaces, stepKindLabel, stepKinds, type StepKind, type TemplateStepDef } from "@/lib/labels";
import { computeTimeline, isBandMove, moveType, stepLabel } from "@/lib/timeline";
import { cn } from "@/lib/utils";
import { stepAccent } from "@/lib/phase";
import { iconOf } from "@/lib/step-visual";

export type EditorStep = TemplateStepDef;
type Row = EditorStep & { key: number };

let nextKey = 0;
const withKey = (s: EditorStep): Row => ({ ...s, key: nextKey++ });

/** Getting there and going home: always people only, timed from the settings and mirrored. */
const GATHER: EditorStep = { kind: "move", label: "Gyülekezés", durationMin: 10, bufferMin: 0, moveFrom: "homes", moveTo: "practice_room", cargo: "people" };
const DISPERSE: EditorStep = { kind: "move", label: "Hazaindulás", durationMin: 0, bufferMin: 0, moveFrom: "practice_room", moveTo: "homes", cargo: "people" };
const isGather = (s: EditorStep | undefined) => !!s && s.kind === "move" && moveType(s) === "gather";
const isDisperse = (s: EditorStep | undefined) => !!s && s.kind === "move" && moveType(s) === "disperse";

/** Editable ordered step list; posts as JSON in the hidden `steps` input. */
export function StepsEditor({ initial, gatherMin }: { initial: EditorStep[]; gatherMin: number }) {
  const [gather, setGather] = useState(() => isGather(initial[0]));
  const [disperse, setDisperse] = useState(() => isDisperse(initial.at(-1)));
  const [rows, setRows] = useState<Row[]>(() =>
    initial.filter((s, i) => !(i === 0 && isGather(s)) && !(i === initial.length - 1 && isDisperse(s))).map(withKey),
  );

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

  // "Egyéb" and travel steps have their own name; the others are named after their type.
  const named = (k: StepKind) => k === "custom" || k === "move";
  const labelOf = (r: EditorStep) => (named(r.kind) ? r.label : stepKindLabel[r.kind]);
  const all: EditorStep[] = [...(gather ? [GATHER] : []), ...rows, ...(disperse ? [DISPERSE] : [])];

  // Only used to name packing steps (loading / unloading) from the travel next to them.
  const packRoles = useMemo(() => {
    const t = computeTimeline(
      { showStart: new Date(0), endMode: "return", preloadStart: null, preloadDurationMin: null },
      rows.map((r) => ({ ...r, id: String(r.key), pinnedAt: null, skipped: false })),
    );
    return new Map(t.steps.map((s) => [s.id, s]));
  }, [rows]);

  const payload = JSON.stringify(
    all.map((r) => ({
      kind: r.kind,
      label: labelOf(r),
      // Travel time is computed from the map; this is only the fallback estimate.
      durationMin: r.kind === "move" && isBandMove(r) ? 60 : r.durationMin,
      bufferMin: 0,
      moveFrom: r.kind === "move" ? (r.moveFrom ?? "practice_room") : null,
      moveTo: r.kind === "move" ? (r.moveTo ?? "venue") : null,
      cargo: r.kind === "move" ? (r.cargo ?? "both") : null,
    })),
  );

  return (
    <div className="flex flex-col gap-2">
      <input type="hidden" name="steps" value={payload} />
      <p className="text-xs text-muted-foreground">
        Csak a lépések hosszát kell megadni. Az utazások idejét a térkép számolja, a ráhagyás és a gyülekezés hossza a Beállításokban van.
      </p>
      <FixedRow
        icon={Users}
        title="Gyülekezés"
        detail={`Otthonról a próbaterembe · ${gatherMin} perc (Beállítások)`}
        checked={gather}
        onChange={setGather}
        testId="tpl-gather"
      />
      <ol className="flex flex-col gap-2">
        {rows.map((r, i) => {
          const p = packRoles.get(String(r.key));
          const a = stepAccent(r);
          const band = r.kind === "move" && isBandMove(r);
          return (
            <li
              key={r.key}
              data-testid="tpl-step"
              className={cn(
                "rounded-xl border p-3",
                r.kind === "show" && cn(a.border, a.soft),
                band && "border-dashed border-sky-700 bg-sky-950/20",
              )}
            >
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center",
                    band ? "rounded-full bg-sky-600 text-white" : cn("rounded-lg border", a.soft, a.text, a.border),
                  )}
                  aria-hidden
                >
                  {createElement(iconOf({ ...r, packRole: p?.packRole ?? null }), { className: "size-4" })}
                </span>
                {named(r.kind) ? (
                  <Input
                    aria-label="Lépés neve"
                    value={r.label}
                    placeholder={r.kind === "move" ? "pl. Utazás a helyszínre" : "pl. Szabadidő"}
                    onChange={(e) => update(r.key, { label: e.target.value })}
                    className="flex-1"
                  />
                ) : (
                  <span className={cn("flex-1 truncate", r.kind === "show" && "font-semibold")}>
                    {p ? stepLabel(p) : stepKindLabel[r.kind]}
                  </span>
                )}
                <Button type="button" variant="ghost" size="icon" aria-label="Fel" onClick={() => move(i, -1)} disabled={i === 0}>
                  <ArrowUp />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label="Le" onClick={() => move(i, 1)} disabled={i === rows.length - 1}>
                  <ArrowDown />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label="Törlés" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                  <Trash2 />
                </Button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 pl-10 text-sm">
                <NativeSelect
                  aria-label="Típus"
                  value={r.kind}
                  onChange={(e) => {
                    const kind = e.target.value as StepKind;
                    // Switching to a named type starts from the current type's name, ready to edit.
                    const patch: Partial<EditorStep> = named(kind) && !named(r.kind) ? { kind, label: stepKindLabel[r.kind] } : { kind };
                    if (kind === "move" && !r.moveFrom) Object.assign(patch, { moveFrom: "practice_room", moveTo: "venue", cargo: "both" });
                    update(r.key, patch);
                  }}
                  className="w-auto"
                >
                  {stepKinds.map((k) => (
                    <option key={k} value={k}>{stepKindLabel[k]}</option>
                  ))}
                </NativeSelect>
                {r.kind === "move" ? (
                  <>
                    <NativeSelect aria-label="Honnan" value={r.moveFrom ?? "practice_room"} onChange={(e) => update(r.key, { moveFrom: e.target.value as EditorStep["moveFrom"] })} className="w-auto">
                      {movePlaces.map((pl) => (
                        <option key={pl} value={pl}>{movePlaceLabel[pl]}</option>
                      ))}
                    </NativeSelect>
                    →
                    <NativeSelect aria-label="Hova" value={r.moveTo ?? "venue"} onChange={(e) => update(r.key, { moveTo: e.target.value as EditorStep["moveTo"] })} className="w-auto">
                      {movePlaces.map((pl) => (
                        <option key={pl} value={pl}>{movePlaceLabel[pl]}</option>
                      ))}
                    </NativeSelect>
                    <NativeSelect aria-label="Mit visz" value={r.cargo ?? "both"} onChange={(e) => update(r.key, { cargo: e.target.value as EditorStep["cargo"] })} className="w-auto">
                      {moveCargos.map((c) => (
                        <option key={c} value={c}>{moveCargoLabel[c]}</option>
                      ))}
                    </NativeSelect>
                  </>
                ) : (
                  <label className="flex items-center gap-1">
                    <Input
                      type="number"
                      min={0}
                      aria-label="Időtartam (perc)"
                      value={r.durationMin}
                      onChange={(e) => update(r.key, { durationMin: Number(e.target.value) || 0 })}
                      className="w-20"
                    />
                    perc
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
      <FixedRow
        icon={House}
        title="Hazaindulás"
        detail="A próbateremből haza · a Gyülekezés tükre"
        checked={disperse}
        onChange={setDisperse}
        testId="tpl-disperse"
      />
    </div>
  );
}

/** Getting there / going home: only whether the day has it. */
function FixedRow({
  icon,
  title,
  detail,
  checked,
  onChange,
  testId,
}: {
  icon: typeof Users;
  title: string;
  detail: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  testId: string;
}) {
  return (
    <label
      data-testid={testId}
      className={cn(
        "flex cursor-pointer items-center gap-3 rounded-xl border border-dashed px-3 py-2.5",
        checked ? "border-indigo-700 bg-indigo-950/30" : "opacity-60",
      )}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-indigo-900 text-indigo-200" aria-hidden>
        {createElement(icon, { className: "size-4" })}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium">{title}</span>
        <span className="text-xs text-muted-foreground">{detail}</span>
      </span>
      <input type="checkbox" className="size-5" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={`${title} kell`} />
    </label>
  );
}
