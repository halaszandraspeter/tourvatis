"use client";

import { createElement, useOptimistic, useState, useTransition, type ReactNode } from "react";
import { DndContext, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AlertTriangle, ArrowRight, GripVertical, Pin, Plus, Trash2 } from "lucide-react";
import { AddressInput } from "@/components/address-input";
import { LiveTime, useReportBusy } from "@/components/busy";
import { TimeGrid } from "@/components/datetime24";
import { Field, NativeSelect } from "@/components/form";
import { ConfirmDialog, DialogFrame } from "@/components/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDialog } from "@/components/use-dialog";
import { movePlaceLabel, movePlaces, stepKindLabel, type MovePlace } from "@/lib/labels";
import { iconOf } from "@/lib/step-visual";
import { formatDuration, toLocalInput } from "@/lib/time";
import { cn } from "@/lib/utils";
import { addStep, deleteStep, reorderSteps, setShowStart, unpinStep, updateStep } from "../actions";

/** Same columns as the read-only run sheet (step-row.tsx). */
const TIME_COL = "w-14 shrink-0 text-right max-sm:hidden";
const NODE_COL = "relative flex w-10 shrink-0 justify-center";

/** One run-sheet row as the editor needs it (serialisable). */
export type EditStep = {
  id: string;
  kind: "move" | "pack" | "soundcheck" | "show" | "custom";
  /** as shown (generic pack steps are named after what they do) */
  label: string;
  /** as stored */
  rawLabel: string;
  /** "HH:MM" as shown, "" when unknown */
  time: string;
  /** the computed start the time was shown for (ISO) */
  startIso: string;
  durationMin: number;
  effectiveMin: number;
  pinned: boolean;
  skipped: boolean;
  moveFrom: MovePlace | null;
  moveTo: MovePlace | null;
  /** band: between practice room / venue / elsewhere (its duration is an estimate); else homes */
  band: boolean;
  placeAddress: string | null;
  placeLat: number | null;
  placeLng: number | null;
  /** where it goes, in words (moves) */
  route: string | null;
  packRole: "in" | "out" | null;
  accent: { soft: string; text: string; border: string };
};

type Run = (work: () => Promise<{ error?: string } | undefined | void>) => void;

function fd(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

/** Every field updateStep expects, from the step as it is (callers override what changes). */
const baseFields = (s: EditStep) => ({
  id: s.id,
  label: s.rawLabel,
  durationMin: String(s.durationMin),
  time: s.time,
  shownTime: s.time,
  computedStart: s.startIso,
});

const sheetBody = "flex flex-col gap-4 p-4";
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

/** The circle: when this step starts. Setting a time fixes it there ("Automatikus" lets it follow again). */
function TimeButton({ step, run, eventId, children }: { step: EditStep; run: Run; eventId: string; children: ReactNode }) {
  if (step.kind === "show") return <ShowTimeButton step={step} run={run} eventId={eventId}>{children}</ShowTimeButton>;
  return <StepTimeButton step={step} run={run}>{children}</StepTimeButton>;
}

/** The concert: its start is the event's start, so the date can change too; every other step follows it. */
function ShowTimeButton({ step, run, eventId, children }: { step: EditStep; run: Run; eventId: string; children: ReactNode }) {
  const dialog = useDialog();
  const [date, setDate] = useState("");
  const [hour, setHour] = useState("");
  const [minute, setMinute] = useState("");
  const time = hour && minute ? `${hour}:${minute}` : "";
  const was = toLocalInput(new Date(step.startIso));
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setDate(was.slice(0, 10));
          setHour(was.slice(11, 13));
          setMinute(was.slice(14, 16));
          dialog.open();
        }}
        className="rounded-full focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
        aria-label={`Koncert kezdete: ${step.time || "?"} – módosítás`}
        data-testid="edit-show-time"
      >
        {children}
      </button>
      <DialogFrame dialog={dialog} title="Koncert kezdete" testId="edit-show-sheet" className="sm:w-[min(26rem,calc(100vw-1.5rem))]">
        <div data-scroll className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto overscroll-contain p-4">
          <p className="text-sm text-muted-foreground">Ehhez igazodik az egész menetrend: minden lépés ennyivel tolódik.</p>
          <Field label="Nap" htmlFor="show-date">
            <Input id="show-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-11" />
          </Field>
          <TimeGrid hour={hour} minute={minute} onHour={setHour} onMinute={setMinute} />
        </div>
        <Footer onCancel={dialog.close}>
          <Button
            type="button"
            size="lg"
            disabled={!date || !time || `${date}T${time}` === was}
            data-testid="edit-show-ok"
            onClick={() => {
              dialog.close();
              run(() => setShowStart(fd({ eventId, date, time })));
            }}
          >
            Mentés
          </Button>
        </Footer>
      </DialogFrame>
    </>
  );
}

function StepTimeButton({ step, run, children }: { step: EditStep; run: Run; children: ReactNode }) {
  const dialog = useDialog();
  const [hour, setHour] = useState("");
  const [minute, setMinute] = useState("");
  const time = hour && minute ? `${hour}:${minute}` : "";
  const editable = step.kind !== "move" && !step.skipped;
  if (!editable) return <>{children}</>;
  return (
    <>
      <button
        type="button"
        onClick={() => {
          const [h, m] = step.time ? step.time.split(":") : ["", ""];
          setHour(h);
          setMinute(m);
          dialog.open();
        }}
        className="rounded-full focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
        aria-label={`${step.label}: kezdés ${step.time || "?"} – módosítás`}
        data-testid="edit-time"
      >
        {children}
      </button>
      <DialogFrame dialog={dialog} title={`${step.label}: kezdés`} testId="edit-time-sheet" className="sm:w-[min(26rem,calc(100vw-1.5rem))]">
        <div data-scroll className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto overscroll-contain p-4">
          <p className="text-sm text-muted-foreground">
            {step.pinned ? (
              <span className="inline-flex items-center gap-1 text-orange-700 dark:text-orange-400">
                <Pin className="size-3.5" aria-hidden /> Kézzel rögzítve. Az „Automatikus” gombbal újra a szomszéd lépésekhez igazodik.
              </span>
            ) : (
              "Most a szomszéd lépésekből számoljuk. Ha megadsz egy időpontot, oda rögzül, és a többi lépés ehhez igazodik."
            )}
          </p>
          <TimeGrid hour={hour} minute={minute} onHour={setHour} onMinute={setMinute} />
        </div>
        <Footer onCancel={dialog.close}>
          {step.pinned && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => {
                dialog.close();
                run(() => unpinStep(fd({ id: step.id })));
              }}
            >
              Automatikus
            </Button>
          )}
          <Button
            type="button"
            size="lg"
            disabled={!time || time === step.time}
            data-testid="edit-time-ok"
            onClick={() => {
              dialog.close();
              run(() => updateStep(undefined, fd({ ...baseFields(step), time })));
            }}
          >
            Mentés
          </Button>
        </Footer>
      </DialogFrame>
    </>
  );
}

const QUICK_MINUTES = [10, 15, 30, 45, 60, 90, 120];

/** How long it takes. */
function DurationButton({ step, run }: { step: EditStep; run: Run }) {
  const dialog = useDialog();
  const [min, setMin] = useState(String(step.durationMin));
  const travel = step.kind === "move";
  const shown = step.effectiveMin > 0 ? formatDuration(step.effectiveMin) : travel ? "" : "0 perc";
  // Home trips are timed from the settings; a band trip's own minutes are only a fallback estimate.
  if (travel && !step.band) return shown ? <span className="text-sm text-muted-foreground">{shown}</span> : null;
  const n = Number(min);
  const valid = min !== "" && Number.isInteger(n) && n >= 0 && n <= 24 * 60;
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setMin(String(step.durationMin));
          dialog.open();
        }}
        className="w-fit rounded-md border border-dashed border-muted-foreground/40 px-1.5 text-sm text-muted-foreground hover:bg-muted"
        data-testid="edit-duration"
      >
        {shown || "időtartam?"}
      </button>
      <DialogFrame dialog={dialog} title={`${step.label}: ${travel ? "becsült menetidő" : "időtartam"}`} testId="edit-duration-sheet" className="sm:w-[min(26rem,calc(100vw-1.5rem))]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) return;
            dialog.close();
            run(() => updateStep(undefined, fd({ ...baseFields(step), durationMin: String(n) })));
          }}
        >
          <div className={sheetBody}>
            {travel && <p className="text-sm text-muted-foreground">Csak akkor számít, ha a menetidőt nem tudjuk kiszámolni.</p>}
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
            <Field label="Perc" htmlFor={`dur-${step.id}`}>
              <Input id={`dur-${step.id}`} type="number" inputMode="numeric" min={0} max={24 * 60} value={min} onChange={(e) => setMin(e.target.value)} className="w-28" />
            </Field>
          </div>
          <Footer onCancel={dialog.close}>
            <Button type="submit" size="lg" disabled={!valid || n === step.durationMin} data-testid="edit-duration-ok">
              Mentés
            </Button>
          </Footer>
        </form>
      </DialogFrame>
    </>
  );
}

/** Honnan / Hova (+ the address of "Egyéb hely", picked from Google's suggestions). */
function PlaceFields({ step, googleEnabled, from, to, setFrom, setTo, idp }: {
  step?: EditStep;
  googleEnabled: boolean;
  from: MovePlace;
  to: MovePlace;
  setFrom: (p: MovePlace) => void;
  setTo: (p: MovePlace) => void;
  idp: string;
}) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Honnan" htmlFor={`${idp}-from`}>
          <NativeSelect id={`${idp}-from`} name="moveFrom" value={from} onChange={(e) => setFrom(e.target.value as MovePlace)}>
            {movePlaces.map((p) => (
              <option key={p} value={p}>{movePlaceLabel[p]}</option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Hova" htmlFor={`${idp}-to`}>
          <NativeSelect id={`${idp}-to`} name="moveTo" value={to} onChange={(e) => setTo(e.target.value as MovePlace)}>
            {movePlaces.map((p) => (
              <option key={p} value={p}>{movePlaceLabel[p]}</option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      {(from === "custom" || to === "custom") && (
        <Field label="Egyéb hely címe" htmlFor={`${idp}-place`}>
          <AddressInput
            id={`${idp}-place`}
            prefix="place"
            defaultAddress={step?.placeAddress}
            defaultLat={step?.placeLat}
            defaultLng={step?.placeLng}
            googleEnabled={googleEnabled}
            placeholder="pl. szállás"
          />
        </Field>
      )}
    </>
  );
}

/** "Egyéb hely" needs an address picked from the suggestions (when address search works). */
function placeError(form: FormData, from: MovePlace, to: MovePlace, googleEnabled: boolean) {
  if (from === to) return "Az utazás két vége legyen különböző.";
  if (from !== "custom" && to !== "custom") return null;
  if (!String(form.get("placeAddress") ?? "").trim()) return "Add meg az egyéb hely címét.";
  if (googleEnabled && !form.get("placeLat")) return "Válaszd ki a címet a javaslatok közül.";
  return null;
}

/** The title: the name, and for a trip also where it goes. */
function TitleButton({ step, run, googleEnabled }: { step: EditStep; run: Run; googleEnabled: boolean }) {
  const dialog = useDialog();
  const travel = step.kind === "move";
  const [label, setLabel] = useState(step.rawLabel);
  const [from, setFrom] = useState<MovePlace>(step.moveFrom ?? "practice_room");
  const [to, setTo] = useState<MovePlace>(step.moveTo ?? "venue");
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setLabel(step.rawLabel);
          setFrom(step.moveFrom ?? "practice_room");
          setTo(step.moveTo ?? "venue");
          setError(null);
          dialog.open();
        }}
        className="flex min-w-0 flex-col items-start rounded-md text-left hover:underline hover:decoration-dashed"
        data-testid="edit-title"
      >
        <span className={cn("flex items-center gap-1.5 truncate text-base", step.kind === "show" && "font-semibold", step.skipped && "text-muted-foreground line-through")}>
          {step.label}
          {step.pinned && <Pin className="size-3.5 shrink-0 text-orange-600 dark:text-orange-400" aria-label="Kézzel rögzítve" />}
        </span>
        {step.route && (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            {step.route.split(" → ")[0]} <ArrowRight className="size-3" aria-hidden /> {step.route.split(" → ")[1]}
          </span>
        )}
        {travel && (step.moveFrom === "custom" || step.moveTo === "custom") && !step.placeAddress?.trim() && (
          <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300" data-testid="place-needed">
            <AlertTriangle className="size-3" aria-hidden /> Cím kell
          </span>
        )}
      </button>
      <DialogFrame dialog={dialog} title={travel ? "Utazás" : "Név"} testId="edit-title-sheet" className="sm:w-[min(30rem,calc(100vw-1.5rem))]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const err = travel ? placeError(form, from, to, googleEnabled) : null;
            if (err) return setError(err);
            if (!label.trim()) return setError("Név kötelező.");
            dialog.close();
            const fields: Record<string, string> = { ...baseFields(step), label: label.trim() };
            if (travel) {
              Object.assign(fields, { moveFrom: from, moveTo: to });
              for (const k of ["placeAddress", "placeLat", "placeLng"]) fields[k] = String(form.get(k) ?? "");
            }
            run(() => updateStep(undefined, fd(fields)));
          }}
        >
          <div className={sheetBody}>
            <Field label="Név" htmlFor={`label-${step.id}`}>
              <Input id={`label-${step.id}`} value={label} onChange={(e) => setLabel(e.target.value)} autoComplete="off" />
            </Field>
            {travel && <PlaceFields step={step} googleEnabled={googleEnabled} from={from} to={to} setFrom={setFrom} setTo={setTo} idp={`edit-${step.id}`} />}
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          </div>
          <Footer onCancel={dialog.close}>
            <Button type="submit" size="lg" data-testid="edit-title-ok">
              Mentés
            </Button>
          </Footer>
        </form>
      </DialogFrame>
    </>
  );
}

function DeleteButton({ step, run }: { step: EditStep; run: Run }) {
  const dialog = useDialog();
  if (step.kind === "show") return <span className="size-11 shrink-0" />;
  return (
    <>
      <button
        type="button"
        onClick={dialog.open}
        className="flex size-11 shrink-0 items-center justify-center rounded-lg text-red-600 hover:bg-red-500/10 dark:text-red-400"
        aria-label={`${step.label} törlése`}
        data-testid="delete-step"
      >
        <Trash2 className="size-5" />
      </button>
      <ConfirmDialog
        dialog={dialog}
        title="Törlöd a lépést?"
        confirmLabel="Igen, törlöm"
        destructive
        testId="delete-step-confirm"
        onConfirm={() => {
          dialog.close();
          run(() => deleteStep(fd({ id: step.id })));
        }}
      >
        <p>
          Törlöd a(z) <strong>{step.label}</strong> lépést?
        </p>
        {step.kind === "move" && <p className="mt-2 text-muted-foreground">Az autó beosztása is törlődik vele.</p>}
      </ConfirmDialog>
    </>
  );
}

const ADD_KINDS = ["custom", "pack", "move", "soundcheck"] as const;

/** A new step right here: a "+" on the line between two rows (or above the first one). */
function AddHere({ eventId, after, run, googleEnabled, first }: { eventId: string; after: EditStep | null; run: Run; googleEnabled: boolean; first?: boolean }) {
  const dialog = useDialog();
  const [kind, setKind] = useState<(typeof ADD_KINDS)[number]>("custom");
  const [label, setLabel] = useState("");
  const [min, setMin] = useState("15");
  const [from, setFrom] = useState<MovePlace>("practice_room");
  const [to, setTo] = useState<MovePlace>("venue");
  const [error, setError] = useState<string | null>(null);
  const reset = () => {
    setKind("custom");
    setLabel("");
    setMin("15");
    setFrom(after?.moveTo && after.moveTo !== "homes" ? after.moveTo : "practice_room");
    setTo("venue");
    setError(null);
    dialog.open();
  };
  const where = after ? `${after.label} után` : "Az elejére";
  return (
    <>
      {first ? (
        <button
          type="button"
          onClick={reset}
          className="mb-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed text-sm font-medium text-muted-foreground hover:bg-muted/40"
          data-testid="add-step-top"
        >
          <Plus className="size-4" aria-hidden /> Lépés hozzáadása
        </button>
      ) : (
        <li className="flex items-center gap-3" aria-label={`Új lépés ide: ${where}`}>
          <span className={TIME_COL} />
          <span className={NODE_COL}>
            <button
              type="button"
              onClick={reset}
              className="relative flex size-7 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-xs hover:border-primary hover:text-primary"
              aria-label={`Új lépés: ${where}`}
              data-testid="add-step-here"
            >
              <Plus className="size-4" />
            </button>
          </span>
          <span className="flex-1" />
        </li>
      )}
      <DialogFrame dialog={dialog} title={`Új lépés · ${where}`} testId="add-step-sheet" className="sm:w-[min(30rem,calc(100vw-1.5rem))]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const travel = kind === "move";
            const name = label.trim() || stepKindLabel[kind];
            const err = travel ? placeError(form, from, to, googleEnabled) : null;
            if (err) return setError(err);
            const n = Number(min);
            if (!travel && !(Number.isInteger(n) && n >= 0)) return setError("Az időtartam percben, egész szám.");
            dialog.close();
            const fields: Record<string, string> = {
              eventId,
              afterStepId: after?.id ?? "",
              kind,
              label: name,
              durationMin: travel ? "0" : String(n),
              moveFrom: from,
              moveTo: to,
            };
            for (const k of ["placeAddress", "placeLat", "placeLng"]) fields[k] = String(form.get(k) ?? "");
            run(() => addStep(undefined, fd(fields)));
          }}
        >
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
            <Field label="Név" htmlFor={`new-label-${after?.id ?? "top"}`}>
              <Input id={`new-label-${after?.id ?? "top"}`} value={label} onChange={(e) => setLabel(e.target.value)} placeholder={stepKindLabel[kind]} autoComplete="off" />
            </Field>
            {kind === "move" ? (
              <PlaceFields googleEnabled={googleEnabled} from={from} to={to} setFrom={setFrom} setTo={setTo} idp={`new-${after?.id ?? "top"}`} />
            ) : (
              <Field label="Időtartam (perc)" htmlFor={`new-dur-${after?.id ?? "top"}`}>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[15, 30, 60].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMin(String(m))}
                      className={cn("h-9 rounded-lg border px-3 text-sm", String(m) === min ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}
                    >
                      {formatDuration(m)}
                    </button>
                  ))}
                  <Input id={`new-dur-${after?.id ?? "top"}`} type="number" inputMode="numeric" min={0} value={min} onChange={(e) => setMin(e.target.value)} className="w-24" />
                </div>
              </Field>
            )}
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          </div>
          <Footer onCancel={dialog.close}>
            <Button type="submit" size="lg" data-testid="add-step-ok">
              Hozzáadás
            </Button>
          </Footer>
        </form>
      </DialogFrame>
    </>
  );
}

/** One row: drag handle, the circle (start time), title and duration, and the bin in place of the weather. */
function EditRow({ step, run, eventId, googleEnabled }: { step: EditStep; run: Run; eventId: string; googleEnabled: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: step.id });
  const travel = step.kind === "move";
  const icon = createElement(iconOf(step), { className: travel ? "size-4" : "size-5" });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("relative flex items-center gap-3 py-1", isDragging && "z-10 opacity-80")}
      data-edit-step={step.kind}
      data-label={step.label}
    >
      <span className={cn(TIME_COL, "font-mono text-base font-semibold tabular-nums", travel && "text-sky-800 dark:text-sky-300", step.skipped && "text-muted-foreground line-through")}>
        <TimeButton step={step} run={run} eventId={eventId}>
          <span className={cn(!travel && !step.skipped && "underline decoration-dashed decoration-muted-foreground/50 underline-offset-4")}><LiveTime>{step.time || "–"}</LiveTime></span>
        </TimeButton>
      </span>
      <span className={NODE_COL}>
        <span className="relative rounded-full bg-background">
          <TimeButton step={step} run={run} eventId={eventId}>
            <span
              className={cn(
                "flex items-center justify-center rounded-full",
                travel ? "size-9 bg-sky-600 text-white" : cn("size-10 border-2", step.accent.soft, step.accent.text, step.accent.border),
                step.skipped && "border-dashed bg-muted text-muted-foreground",
                !travel && !step.skipped && "ring-2 ring-primary/40 ring-offset-2 ring-offset-background",
              )}
            >
              {icon}
            </span>
          </TimeButton>
          {/* Phones: the time under the circle, like the read-only view. */}
          {step.time && (
            <span className="absolute top-full left-1/2 mt-1 -translate-x-1/2 rounded bg-background px-0.5 font-mono text-[11px] leading-tight font-semibold whitespace-nowrap tabular-nums sm:hidden">
              <LiveTime>{step.time}</LiveTime>
            </span>
          )}
        </span>
      </span>
      <div
        className={cn(
          "flex min-h-16 min-w-0 flex-1 items-center gap-2 rounded-xl py-1.5 pr-1 pl-1.5",
          travel ? "border border-dashed border-sky-500/50" : "border bg-card shadow-xs",
          step.kind === "show" && cn("border-2", step.accent.border, step.accent.soft),
        )}
      >
        <span {...listeners} {...attributes} className="flex h-11 w-7 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground" aria-label={`${step.label} áthelyezése`} data-testid="drag-step">
          <GripVertical className="size-5" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-snug">
          <TitleButton step={step} run={run} googleEnabled={googleEnabled} />
          <DurationButton step={step} run={run} />
        </span>
        <DeleteButton step={step} run={run} />
      </div>
    </li>
  );
}

/**
 * The run sheet in edit mode: rows can be dragged into a new order, the circle sets a start time,
 * the title (and a trip's places) and the duration open their own popup, the bin deletes, and a
 * "+" between two rows adds a step right there. Cards don't open here.
 */
export function TimelineEditor({ eventId, steps, googleEnabled }: { eventId: string; steps: EditStep[]; googleEnabled: boolean }) {
  const [rows, reorder] = useOptimistic(steps, (cur, ids: string[]) => ids.map((id) => cur.find((s) => s.id === id)!).filter(Boolean));
  const [pending, startTransition] = useTransition();
  useReportBusy(pending);
  const [error, setError] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
  );
  const run: Run = (work) =>
    startTransition(async () => {
      try {
        const res = await work();
        setError(res && "error" in res && res.error ? res.error : null);
      } catch {
        setError("A mentés nem sikerült, próbáld újra.");
      }
    });

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const ids = rows.map((s) => s.id);
    const next = arrayMove(ids, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id)));
    run(async () => {
      reorder(next);
      return reorderSteps(fd({ eventId, stepIds: next.join(",") }));
    });
  }

  return (
    <div data-testid="timeline-editor">
      <AddHere eventId={eventId} after={null} run={run} googleEnabled={googleEnabled} first />
      <p className={cn("h-4 text-xs text-muted-foreground transition-opacity", pending ? "opacity-100" : "opacity-0")} aria-live="polite">
        {pending ? "Mentés, idők számolása…" : ""}
      </p>
      {error && <p className="mb-2 text-sm text-destructive" role="alert">{error}</p>}
      <div className="relative">
        <span className="absolute top-4 bottom-4 left-[1.25rem] w-[3px] -translate-x-1/2 rounded-full bg-muted-foreground/35 sm:left-[5.5rem]" aria-hidden />
        <DndContext id={`timeline-${eventId}`} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={rows.map((s) => s.id)} strategy={verticalListSortingStrategy}>
            <ol className="relative flex flex-col gap-1">
              {rows.map((s) => (
                <EditRowWithAdd key={s.id} step={s} eventId={eventId} run={run} googleEnabled={googleEnabled} />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      </div>
    </div>
  );
}

function EditRowWithAdd({ step, eventId, run, googleEnabled }: { step: EditStep; eventId: string; run: Run; googleEnabled: boolean }) {
  return (
    <>
      <EditRow step={step} run={run} eventId={eventId} googleEnabled={googleEnabled} />
      <AddHere eventId={eventId} after={step} run={run} googleEnabled={googleEnabled} />
    </>
  );
}
