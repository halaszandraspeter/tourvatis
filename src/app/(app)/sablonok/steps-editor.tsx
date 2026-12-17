"use client";

import { createElement, useId, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { DndContext, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowRight, GripVertical, Plus, Trash2 } from "lucide-react";
import { Field, NativeSelect } from "@/components/form";
import { ConfirmDialog, DialogFrame } from "@/components/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDialog } from "@/components/use-dialog";
import { movePlaceLabel, movePlaces, stepKindLabel, type MovePlace, type StepKind, type TemplateStepDef } from "@/lib/labels";
import { stepAccent } from "@/lib/phase";
import { iconOf } from "@/lib/step-visual";
import { computeTimeline, isBandMove, moveType, stepLabel } from "@/lib/timeline";
import { formatDuration } from "@/lib/time";
import { cn } from "@/lib/utils";

export type EditorStep = TemplateStepDef;
type Row = EditorStep & { key: number };

let nextKey = 0;
const withKey = (s: EditorStep): Row => ({ ...s, key: nextKey++ });

/** Getting there and going home: always people only, timed from the settings and mirrored. */
const GATHER: EditorStep = { kind: "move", label: "Gyülekezés", durationMin: 10, moveFrom: "homes", moveTo: "practice_room", cargo: "people" };
const DISPERSE: EditorStep = { kind: "move", label: "Hazaindulás", durationMin: 0, moveFrom: "practice_room", moveTo: "homes", cargo: "people" };
const isGather = (s: EditorStep | undefined) => !!s && s.kind === "move" && moveType(s) === "gather";
const isDisperse = (s: EditorStep | undefined) => !!s && s.kind === "move" && moveType(s) === "disperse";

/** "Egyéb" and travel steps have their own name; the others are named after their type. */
const named = (k: StepKind) => k === "custom" || k === "move";

/** Same node column as the event's run sheet editor. */
const NODE_COL = "relative flex w-10 shrink-0 justify-center";
const sheetBody = "flex flex-col gap-4 p-4";
const SHEET = "sm:w-[min(30rem,calc(100vw-1.5rem))]";
const QUICK_MINUTES = [10, 15, 30, 45, 60, 90, 120];
const ADD_KINDS = ["custom", "pack", "move", "soundcheck"] as const;

/** Popups sit inside the template's form: Enter saves the popup instead of the whole form. */
const enterTo = (save: () => void) => (e: KeyboardEvent) => {
  if (e.key === "Enter") {
    e.preventDefault();
    save();
  }
};

function Footer({ children, onCancel }: { children: ReactNode; onCancel: () => void }) {
  return (
    <div className="flex justify-end gap-2 border-t px-4 py-3">
      <Button type="button" variant="ghost" size="lg" onClick={onCancel}>
        Mégse
      </Button>
      {children}
    </div>
  );
}

function PlaceFields({ from, to, setFrom, setTo, idp }: { from: MovePlace; to: MovePlace; setFrom: (p: MovePlace) => void; setTo: (p: MovePlace) => void; idp: string }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="Honnan" htmlFor={`${idp}-from`}>
        <NativeSelect id={`${idp}-from`} value={from} onChange={(e) => setFrom(e.target.value as MovePlace)}>
          {movePlaces.map((p) => (
            <option key={p} value={p}>{movePlaceLabel[p]}</option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Hova" htmlFor={`${idp}-to`}>
        <NativeSelect id={`${idp}-to`} value={to} onChange={(e) => setTo(e.target.value as MovePlace)}>
          {movePlaces.map((p) => (
            <option key={p} value={p}>{movePlaceLabel[p]}</option>
          ))}
        </NativeSelect>
      </Field>
    </div>
  );
}

function DurationChoice({ min, setMin, id, onEnter }: { min: string; setMin: (v: string) => void; id: string; onEnter: () => void }) {
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {QUICK_MINUTES.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMin(String(m))}
            className={cn("h-10 rounded-lg border px-3 text-sm tabular-nums", String(m) === min ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}
          >
            {formatDuration(m)}
          </button>
        ))}
      </div>
      <Field label="Perc" htmlFor={id}>
        <Input id={id} type="number" inputMode="numeric" min={0} max={24 * 60} value={min} onChange={(e) => setMin(e.target.value)} onKeyDown={enterTo(onEnter)} className="w-28" />
      </Field>
    </>
  );
}

const validMin = (min: string) => {
  const n = Number(min);
  return min !== "" && Number.isInteger(n) && n >= 0 && n <= 24 * 60 ? n : null;
};

/** The title: the name, and for a trip also where it goes. */
function TitleButton({ row, shown, onChange }: { row: Row; shown: string; onChange: (p: Partial<EditorStep>) => void }) {
  const dialog = useDialog();
  const travel = row.kind === "move";
  const [label, setLabel] = useState(row.label);
  const [from, setFrom] = useState<MovePlace>(row.moveFrom ?? "practice_room");
  const [to, setTo] = useState<MovePlace>(row.moveTo ?? "venue");
  const [error, setError] = useState<string | null>(null);
  const uid = useId();
  const save = () => {
    if (named(row.kind) && !label.trim()) return setError("Név kötelező.");
    if (travel && from === to) return setError("Az utazás két vége legyen különböző.");
    dialog.close();
    onChange(travel ? { label: label.trim(), moveFrom: from, moveTo: to } : named(row.kind) ? { label: label.trim() } : {});
  };
  const title = (
    <>
      <span className={cn("truncate text-base", row.kind === "show" && "font-semibold")}>{shown}</span>
      {travel && (
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          {movePlaceLabel[row.moveFrom ?? "practice_room"]} <ArrowRight className="size-3" aria-hidden /> {movePlaceLabel[row.moveTo ?? "venue"]}
        </span>
      )}
    </>
  );
  // Steps named after their type have nothing to rename.
  if (!named(row.kind)) return <span className="flex min-w-0 flex-col items-start">{title}</span>;
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setLabel(row.label);
          setFrom(row.moveFrom ?? "practice_room");
          setTo(row.moveTo ?? "venue");
          setError(null);
          dialog.open();
        }}
        className="flex min-w-0 flex-col items-start rounded-md text-left hover:underline hover:decoration-dashed"
        data-testid="tpl-title"
      >
        {title}
      </button>
      <DialogFrame dialog={dialog} title={travel ? "Utazás" : "Név"} testId="tpl-title-sheet" className={SHEET}>
        <div className={sheetBody}>
          <Field label="Név" htmlFor={`${uid}-label`}>
            <Input id={`${uid}-label`} value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={enterTo(save)} autoComplete="off" />
          </Field>
          {travel && <PlaceFields from={from} to={to} setFrom={setFrom} setTo={setTo} idp={`${uid}-place`} />}
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </div>
        <Footer onCancel={dialog.close}>
          <Button type="button" size="lg" onClick={save} data-testid="tpl-title-ok">
            Kész
          </Button>
        </Footer>
      </DialogFrame>
    </>
  );
}

/** How long it takes; a band trip is timed from the map. */
function DurationButton({ row, onChange }: { row: Row; onChange: (p: Partial<EditorStep>) => void }) {
  const dialog = useDialog();
  const [min, setMin] = useState(String(row.durationMin));
  const uid = useId();
  if (row.kind === "move") return <span className="text-sm text-muted-foreground">a térkép számolja</span>;
  const n = validMin(min);
  const save = () => {
    if (n == null) return;
    dialog.close();
    onChange({ durationMin: n });
  };
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setMin(String(row.durationMin));
          dialog.open();
        }}
        className="w-fit rounded-md border border-dashed border-muted-foreground/40 px-1.5 text-sm text-muted-foreground hover:bg-muted"
        data-testid="tpl-duration"
      >
        {formatDuration(row.durationMin)}
      </button>
      <DialogFrame dialog={dialog} title="Időtartam" testId="tpl-duration-sheet" className={SHEET}>
        <div className={sheetBody}>
          <DurationChoice min={min} setMin={setMin} id={`${uid}-dur`} onEnter={save} />
        </div>
        <Footer onCancel={dialog.close}>
          <Button type="button" size="lg" disabled={n == null} onClick={save} data-testid="tpl-duration-ok">
            Kész
          </Button>
        </Footer>
      </DialogFrame>
    </>
  );
}

function DeleteButton({ shown, onDelete, show }: { shown: string; onDelete: () => void; show: boolean }) {
  const dialog = useDialog();
  // There is always exactly one concert: everything is timed from it.
  if (show) return <span className="size-11 shrink-0" />;
  return (
    <>
      <button
        type="button"
        onClick={dialog.open}
        className="flex size-11 shrink-0 items-center justify-center rounded-lg text-red-600 hover:bg-red-500/10 dark:text-red-400"
        aria-label={`${shown} törlése`}
        data-testid="tpl-delete"
      >
        <Trash2 className="size-5" />
      </button>
      <ConfirmDialog
        dialog={dialog}
        title="Törlöd a lépést?"
        confirmLabel="Igen, törlöm"
        destructive
        testId="tpl-delete-confirm"
        onConfirm={() => {
          dialog.close();
          onDelete();
        }}
      >
        <p>
          Törlöd a(z) <strong>{shown}</strong> lépést? (A sablon a Mentéssel változik.)
        </p>
      </ConfirmDialog>
    </>
  );
}

/** A new step right here: a "+" on the line between two rows, or the button above the list. */
function AddHere({ where, onAdd, first }: { where: string; onAdd: (s: EditorStep) => void; first?: boolean }) {
  const dialog = useDialog();
  const [kind, setKind] = useState<(typeof ADD_KINDS)[number]>("custom");
  const [label, setLabel] = useState("");
  const [min, setMin] = useState("15");
  const [from, setFrom] = useState<MovePlace>("practice_room");
  const [to, setTo] = useState<MovePlace>("venue");
  const [error, setError] = useState<string | null>(null);
  const uid = useId();
  const open = () => {
    setKind("custom");
    setLabel("");
    setMin("15");
    setFrom("practice_room");
    setTo("venue");
    setError(null);
    dialog.open();
  };
  const save = () => {
    const travel = kind === "move";
    if (travel && from === to) return setError("Az utazás két vége legyen különböző.");
    const n = validMin(min);
    if (!travel && n == null) return setError("Az időtartam percben, egész szám.");
    dialog.close();
    onAdd({
      kind,
      label: named(kind) ? label.trim() || stepKindLabel[kind] : stepKindLabel[kind],
      durationMin: travel ? 60 : n!,
      ...(travel ? { moveFrom: from, moveTo: to, cargo: "both" as const } : {}),
    });
  };
  return (
    <>
      {first ? (
        <button
          type="button"
          onClick={open}
          className="mb-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed text-sm font-medium text-muted-foreground hover:bg-muted/40"
          data-testid="tpl-add-top"
        >
          <Plus className="size-4" aria-hidden /> Lépés hozzáadása
        </button>
      ) : (
        <li className="flex items-center gap-3" aria-label={`Új lépés ide: ${where}`}>
          <span className={NODE_COL}>
            <button
              type="button"
              onClick={open}
              className="relative flex size-7 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-xs hover:border-primary hover:text-primary"
              aria-label={`Új lépés: ${where}`}
              data-testid="tpl-add-here"
            >
              <Plus className="size-4" />
            </button>
          </span>
          <span className="flex-1" />
        </li>
      )}
      <DialogFrame dialog={dialog} title={`Új lépés · ${where}`} testId="tpl-add-sheet" className={SHEET}>
        <div className={sheetBody}>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label="Típus">
            {ADD_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={k === kind}
                onClick={() => setKind(k)}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 rounded-lg border text-sm",
                  k === kind ? "border-primary bg-primary/10 font-medium text-primary" : "hover:bg-muted",
                )}
                data-kind={k}
              >
                {createElement(iconOf({ kind: k }), { className: "size-5", "aria-hidden": true })}
                {stepKindLabel[k]}
              </button>
            ))}
          </div>
          {named(kind) && (
            <Field label="Név" htmlFor={`${uid}-label`}>
              <Input id={`${uid}-label`} value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={enterTo(save)} placeholder={stepKindLabel[kind]} autoComplete="off" />
            </Field>
          )}
          {kind === "move" ? (
            <PlaceFields from={from} to={to} setFrom={setFrom} setTo={setTo} idp={`${uid}-place`} />
          ) : (
            <DurationChoice min={min} setMin={setMin} id={`${uid}-dur`} onEnter={save} />
          )}
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </div>
        <Footer onCancel={dialog.close}>
          <Button type="button" size="lg" onClick={save} data-testid="tpl-add-ok">
            Hozzáadás
          </Button>
        </Footer>
      </DialogFrame>
    </>
  );
}

/** The circle on the line. */
function Node({ step, packRole }: { step: EditorStep; packRole?: "in" | "out" | null }) {
  const travel = step.kind === "move";
  const a = stepAccent(step);
  return (
    <span className={NODE_COL}>
      <span className="relative rounded-full bg-background">
        <span
          className={cn(
            "flex items-center justify-center rounded-full",
            travel ? "size-9 bg-sky-600 text-white" : cn("size-10 border-2", a.soft, a.text, a.border),
          )}
          aria-hidden
        >
          {createElement(iconOf({ ...step, packRole }), { className: travel ? "size-4" : "size-5" })}
        </span>
      </span>
    </span>
  );
}

function StepRow({ row, shown, packRole, onChange, onDelete }: { row: Row; shown: string; packRole: "in" | "out" | null; onChange: (p: Partial<EditorStep>) => void; onDelete: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: String(row.key) });
  const travel = row.kind === "move";
  const a = stepAccent(row);
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("relative flex items-center gap-3 py-1", isDragging && "z-10 opacity-80")}
      data-testid="tpl-step"
      data-label={shown}
    >
      <Node step={row} packRole={packRole} />
      <div
        className={cn(
          "flex min-h-16 min-w-0 flex-1 items-center gap-2 rounded-xl py-1.5 pr-1 pl-1.5",
          travel ? "border border-dashed border-sky-500/50" : "border bg-card shadow-xs",
          row.kind === "show" && cn("border-2", a.border, a.soft),
        )}
      >
        <span {...listeners} {...attributes} className="flex h-11 w-7 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground" aria-label={`${shown} áthelyezése`} data-testid="tpl-drag">
          <GripVertical className="size-5" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-snug">
          <TitleButton row={row} shown={shown} onChange={onChange} />
          <DurationButton row={row} onChange={onChange} />
        </span>
        <DeleteButton shown={shown} onDelete={onDelete} show={row.kind === "show"} />
      </div>
    </li>
  );
}

/** Getting there / going home: on the line like the others, only whether the day has it. */
function FixedRow({ step, title, detail, checked, onChange, testId }: { step: EditorStep; title: string; detail: string; checked: boolean; onChange: (v: boolean) => void; testId: string }) {
  return (
    <li className={cn("flex items-center gap-3 py-1", !checked && "opacity-60")}>
      <Node step={step} />
      <label
        data-testid={testId}
        className={cn(
          "flex min-h-16 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl border border-dashed py-1.5 pr-3 pl-3",
          checked ? "border-indigo-700 bg-indigo-950/30" : "",
        )}
      >
        <span className="flex min-w-0 flex-1 flex-col leading-snug">
          <span className="text-base">{title}</span>
          <span className="text-xs text-muted-foreground">{detail}</span>
        </span>
        <input type="checkbox" className="size-5 shrink-0 accent-amber-600" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={`${title} kell`} />
      </label>
    </li>
  );
}

/**
 * The template's steps, edited like the event's run sheet in edit mode: drag to reorder, the
 * title (and a trip's places) and the duration open a popup, the bin deletes, a "+" between rows
 * adds a step there. Changes are kept here and saved with the form (posted as JSON in `steps`).
 */
export function StepsEditor({ initial, gatherMin }: { initial: EditorStep[]; gatherMin: number }) {
  const [gather, setGather] = useState(() => isGather(initial[0]));
  const [disperse, setDisperse] = useState(() => isDisperse(initial.at(-1)));
  const [rows, setRows] = useState<Row[]>(() =>
    initial.filter((s, i) => !(i === 0 && isGather(s)) && !(i === initial.length - 1 && isDisperse(s))).map(withKey),
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
  );

  const update = (key: number, patch: Partial<EditorStep>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const insertAt = (i: number, s: EditorStep) => setRows((rs) => [...rs.slice(0, i), withKey(s), ...rs.slice(i)]);
  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    setRows((rs) => {
      const ids = rs.map((r) => String(r.key));
      return arrayMove(rs, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over!.id)));
    });
  }

  const labelOf = (r: EditorStep) => (named(r.kind) ? r.label : stepKindLabel[r.kind]);
  const all: EditorStep[] = [...(gather ? [GATHER] : []), ...rows, ...(disperse ? [DISPERSE] : [])];

  // Only used to name packing steps (loading / unloading) from the travel next to them.
  const computed = useMemo(() => {
    const t = computeTimeline(
      { showStart: new Date(0), endMode: "return", preloadStart: null, preloadDurationMin: null },
      rows.map((r) => ({ ...r, id: String(r.key), pinnedAt: null, skipped: false })),
    );
    return new Map(t.steps.map((s) => [s.id, s]));
  }, [rows]);
  const shownOf = (r: Row) => {
    const c = computed.get(String(r.key));
    return c ? stepLabel(c) : labelOf(r);
  };

  const payload = JSON.stringify(
    all.map((r) => ({
      kind: r.kind,
      label: labelOf(r),
      // Travel time is computed from the map; this is only the fallback estimate.
      durationMin: r.kind === "move" && isBandMove(r) ? 60 : r.durationMin,
      moveFrom: r.kind === "move" ? (r.moveFrom ?? "practice_room") : null,
      moveTo: r.kind === "move" ? (r.moveTo ?? "venue") : null,
      cargo: r.kind === "move" ? (r.cargo ?? "both") : null,
    })),
  );

  return (
    <div data-testid="tpl-steps">
      <input type="hidden" name="steps" value={payload} />
      <p className="mb-3 text-xs text-muted-foreground">
        Csak a lépések hosszát kell megadni. Az utazások idejét a térkép számolja, a ráhagyás és a gyülekezés hossza a Beállításokban van.
      </p>
      <AddHere where="Az elejére" onAdd={(s) => insertAt(0, s)} first />
      <div className="relative">
        <span className="absolute top-4 bottom-4 left-[1.25rem] w-[3px] -translate-x-1/2 rounded-full bg-muted-foreground/35" aria-hidden />
        <ol className="relative flex flex-col gap-1">
          <FixedRow step={GATHER} title="Gyülekezés" detail={`Otthonról a próbaterembe · ${gatherMin} perc (Beállítások)`} checked={gather} onChange={setGather} testId="tpl-gather" />
          <DndContext id="template-steps" sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={rows.map((r) => String(r.key))} strategy={verticalListSortingStrategy}>
              {rows.map((r, i) => (
                <RowWithAdd
                  key={r.key}
                  row={r}
                  shown={shownOf(r)}
                  packRole={computed.get(String(r.key))?.packRole ?? null}
                  onChange={(p) => update(r.key, p)}
                  onDelete={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                  onAdd={(s) => insertAt(i + 1, s)}
                />
              ))}
            </SortableContext>
          </DndContext>
          <FixedRow step={DISPERSE} title="Hazaindulás" detail="A próbateremből haza · a Gyülekezés tükre" checked={disperse} onChange={setDisperse} testId="tpl-disperse" />
        </ol>
      </div>
    </div>
  );
}

function RowWithAdd({ row, shown, packRole, onChange, onDelete, onAdd }: { row: Row; shown: string; packRole: "in" | "out" | null; onChange: (p: Partial<EditorStep>) => void; onDelete: () => void; onAdd: (s: EditorStep) => void }) {
  return (
    <>
      <StepRow row={row} shown={shown} packRole={packRole} onChange={onChange} onDelete={onDelete} />
      <AddHere where={`${shown} után`} onAdd={onAdd} />
    </>
  );
}
