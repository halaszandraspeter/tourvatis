"use client";

import { Car as CarIcon } from "lucide-react";
import { SectionTitle } from "@/components/section-title";
import { createContext, useContext, useOptimistic, useState, useTransition, type ReactNode } from "react";
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { AlertTriangle, GripVertical, Trash2, X } from "lucide-react";
import { NativeSelect } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/avatar";
import { SizeBadge } from "@/components/size-badge";
import type { Board, BoardBundle, BoardCar, BoardPerson } from "@/lib/events";
import { cargoInfo, type CargoInfo } from "@/lib/cargo";
import { ACCENTS } from "@/lib/colors";
import { stopLabel } from "@/lib/labels";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { boardAction, boardFormAction } from "./board-actions";

type Leg = "out" | "back";
type Person = BoardPerson;
/** Active people not coming yet; choosing one in a car adds them to the event. */
type Candidate = Person & { crew: boolean };
const CandidatesContext = createContext<Candidate[]>([]);

function CandidateOptions() {
  const candidates = useContext(CandidatesContext);
  if (!candidates.length) return null;
  return (
    <optgroup label="Még nem jön – hozzáadás">
      {candidates.map((p) => (
        <option key={p.personId} value={p.personId}>{p.name}{p.crew ? " (stáb/vendég)" : ""}</option>
      ))}
    </optgroup>
  );
}
type Move =
  | { kind: "person"; personId: string; name?: string; to: { eventCarId: string; role: "driver" | "passenger" } | null }
  | { kind: "bundle"; bundleId: string; to: string | null }
  | { kind: "clearDriver"; eventCarId: string }
  | { kind: "removeCar"; eventCarId: string }
  | { kind: "addCar"; carId: string }
  | { kind: "setStop"; seatId: string; stop: "none" | "home" | "enroute" };

/** The optimistic counterpart of a board form submission (null: wait for the server). */
function moveOf(f: Record<string, string>): Move | null {
  switch (f.op) {
    case "placePerson":
      return { kind: "person", personId: f.personId, to: f.eventCarId ? { eventCarId: f.eventCarId, role: f.role === "driver" ? "driver" : "passenger" } : null };
    case "setDriver":
      return f.personId ? { kind: "person", personId: f.personId, to: { eventCarId: f.eventCarId, role: "driver" } } : { kind: "clearDriver", eventCarId: f.eventCarId };
    case "placeBundle":
      return f.bundleId ? { kind: "bundle", bundleId: f.bundleId, to: f.eventCarId || null } : null;
    case "removeCar":
      return { kind: "removeCar", eventCarId: f.eventCarId };
    case "addCar":
      return f.carId ? { kind: "addCar", carId: f.carId } : null;
    case "setStop":
      return { kind: "setStop", seatId: f.seatId, stop: f.stop as "none" | "home" | "enroute" };
    default:
      return null;
  }
}

/** Optimistic version of the server's board operations (times are refreshed by the server). */
function applyMove(board: Board, m: Move): Board {
  const cars = board.cars.map((c) => ({ ...c, passengers: [...c.passengers], bundles: [...c.bundles] }));
  if (m.kind === "clearDriver") {
    const c = cars.find((x) => x.eventCarId === m.eventCarId);
    if (!c?.driver) return board;
    const pool = [...board.poolPeople, c.driver];
    c.driver = null;
    return { ...board, cars, poolPeople: pool };
  }
  if (m.kind === "removeCar") {
    const c = cars.find((x) => x.eventCarId === m.eventCarId);
    if (!c) return board;
    return {
      ...board,
      cars: cars.filter((x) => x !== c),
      poolPeople: [...board.poolPeople, ...(c.driver ? [c.driver] : []), ...c.passengers.map((p) => ({ personId: p.personId, name: p.name, pictureId: p.pictureId }))],
      poolBundles: [...board.poolBundles, ...c.bundles.map((b) => ({ bundleId: b.bundleId, name: b.name, size: b.size, pictureId: b.pictureId }))],
    };
  }
  if (m.kind === "addCar") {
    const info = board.availableCars.find((c) => c.carId === m.carId);
    if (!info) return board;
    const placeholder: BoardCar = {
      eventCarId: `tmp-${m.carId}`,
      carId: m.carId,
      plate: info.plate,
      model: null,
      seats: 0,
      trunkSlots: 0,
      color: info.color,
      pictureId: null,
      driver: null,
      direct: false,
      passengers: [],
      bundles: [],
      schedule: { carId: m.carId, start: null, end: null, practiceRoomAt: null, stops: [] },
      routeNote: null,
    };
    return { ...board, cars: [...cars, placeholder], availableCars: board.availableCars.filter((c) => c.carId !== m.carId) };
  }
  if (m.kind === "setStop") {
    for (const c of cars) c.passengers = c.passengers.map((p) => (p.seatId === m.seatId ? { ...p, stop: m.stop, at: null } : p));
    return { ...board, cars };
  }
  if (m.kind === "person") {
    let person: Person | undefined =
      board.poolPeople.find((p) => p.personId === m.personId) ?? (m.name ? { personId: m.personId, name: m.name } : undefined);
    for (const c of cars) {
      if (c.driver?.personId === m.personId) {
        person = c.driver;
        c.driver = null;
      }
      const i = c.passengers.findIndex((p) => p.personId === m.personId);
      if (i >= 0) {
        person = c.passengers[i];
        c.passengers.splice(i, 1);
      }
    }
    if (!person) return board;
    let pool = board.poolPeople.filter((p) => p.personId !== m.personId);
    const target = m.to && cars.find((c) => c.eventCarId === m.to!.eventCarId);
    const who = { personId: person.personId, name: person.name, pictureId: person.pictureId };
    if (!target) pool = [...pool, who];
    else if (m.to!.role === "driver") {
      if (target.driver) pool = [...pool, target.driver];
      target.driver = who;
    } else {
      target.passengers.push({ seatId: `tmp-${person.personId}`, ...who, stop: "none", at: null, address: null });
    }
    return { ...board, cars, poolPeople: pool };
  }
  let bundle: BoardBundle | undefined = board.poolBundles.find((b) => b.bundleId === m.bundleId) ?? board.otherBundles.find((b) => b.bundleId === m.bundleId);
  for (const c of cars) {
    const i = c.bundles.findIndex((b) => b.bundleId === m.bundleId);
    if (i >= 0) {
      bundle = c.bundles[i];
      c.bundles.splice(i, 1);
    }
  }
  if (!bundle) return board;
  let poolBundles = board.poolBundles.filter((b) => b.bundleId !== m.bundleId);
  const otherBundles = board.otherBundles.filter((b) => b.bundleId !== m.bundleId);
  const target = m.to && cars.find((c) => c.eventCarId === m.to);
  if (target) target.bundles.push(bundle);
  else poolBundles = [...poolBundles, bundle];
  return { ...board, cars, poolBundles, otherBundles };
}

function fd(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

/** Runs a board operation optimistically (provided by BoardView). */
const RunContext = createContext<((fields: Record<string, string>) => void) | null>(null);

/**
 * A board operation form. With JavaScript it runs optimistically through BoardView (the board
 * changes at once, times follow when the server answers); without, it posts `boardFormAction`.
 */
function OpForm({ fields, children, className }: { fields: Record<string, string>; children: ReactNode; className?: string }) {
  const run = useContext(RunContext);
  return (
    <form
      action={boardFormAction}
      className={className}
      onSubmit={(e) => {
        if (!run) return;
        e.preventDefault();
        const data = Object.fromEntries([...new FormData(e.currentTarget).entries()].map(([k, v]) => [k, String(v)]));
        run(data);
      }}
    >
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children}
    </form>
  );
}

function AutoSelect(props: React.ComponentProps<"select">) {
  return <NativeSelect {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}

function Chip({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id });
  return (
    <div
      ref={setNodeRef}
      data-id={id}
      style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined}
      className={cn("flex items-center gap-1.5 rounded-lg border bg-background px-2 py-1.5 text-sm", isDragging && "z-50 shadow-lg", className)}
    >
      <span {...listeners} {...attributes} className="cursor-grab touch-none text-muted-foreground" aria-label="Húzd át">
        <GripVertical className="size-4" />
      </span>
      {children}
    </div>
  );
}

function Drop({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={cn(className, isOver && "ring-2 ring-primary")}>
      {children}
    </div>
  );
}

const t = (d: Date | null) => (d ? formatTime(d) : "?");

/** Seats as boxes: people, gear spilling out of the boot, free seats, then the boot itself. */
function SeatMap({ car, people, cargo }: { car: BoardCar; people: number; cargo: CargoInfo }) {
  const a = ACCENTS[car.color];
  const boxes = Array.from({ length: Math.max(car.seats, people + cargo.overflow) }, (_, i) => {
    if (i < people) return i < car.seats - cargo.overflow ? "person" : "clash";
    if (i >= car.seats - cargo.overflow && i < car.seats) return "gear";
    return i < car.seats ? "free" : "clash";
  });
  // Gear that fits in the boot, per boot slot (0..1).
  const inTrunk = Math.min(cargo.cargoSeats, car.trunkSlots);
  return (
    <div className="flex flex-wrap items-center gap-1" aria-hidden>
      {boxes.map((k, i) => (
        <span
          key={i}
          className={cn(
            "size-3.5 rounded-sm border",
            k === "person" && cn(a.dot, "border-transparent"),
            k === "gear" && "border-amber-500 bg-amber-300 dark:bg-amber-600",
            k === "clash" && "border-red-600 bg-red-500",
            k === "free" && "border-dashed border-muted-foreground/40",
          )}
        />
      ))}
      {car.trunkSlots > 0 && <span className="mx-0.5 h-3.5 w-px bg-border" />}
      {Array.from({ length: car.trunkSlots }, (_, i) => {
        const fill = Math.max(0, Math.min(1, inTrunk - i));
        return (
          <span key={`t${i}`} className="relative size-3.5 overflow-hidden rounded-sm border border-amber-400/70">
            <span className="absolute inset-y-0 left-0 bg-amber-300 dark:bg-amber-600" style={{ width: `${fill * 100}%` }} />
          </span>
        );
      })}
    </div>
  );
}

function CarCard({ car, board, eventId, attending }: { car: BoardCar; board: Board; eventId: string; attending: Person[] }) {
  const a = ACCENTS[car.color];
  if (car.eventCarId.startsWith("tmp-")) {
    return (
      <div className={cn("flex flex-col gap-2 rounded-xl border border-t-4 p-3 opacity-60", a.border)}>
        <div className="font-mono font-semibold tracking-wide">{car.plate}</div>
        <div className="text-xs text-muted-foreground">Hozzáadás…</div>
      </div>
    );
  }
  const used = car.passengers.length + (car.driver ? 1 : 0);
  const cargo = cargoInfo(car, car.bundles.map((b) => b.size), used);
  const leg = board.leg;
  const s = car.schedule;
  const otherCars = board.cars.filter((o) => o.eventCarId !== car.eventCarId && o.bundles.length);
  return (
    <Drop id={`car:${car.eventCarId}`} className={cn("flex flex-col gap-2 rounded-xl border border-t-4 bg-card p-3", a.border)}>
      <div className="flex items-start gap-2">
        <Avatar kind="car" name={car.plate} pictureId={car.pictureId} color={car.color} size="md" />
        <div className="min-w-0 flex-1">
          <div className={cn("inline-block rounded px-1.5 font-mono font-semibold tracking-wide", a.soft, a.text)}>{car.plate}</div>
          <div className="truncate text-xs text-muted-foreground">{car.model}</div>
        </div>
        <span
          className={cn(
            "rounded-md px-1.5 py-0.5 text-xs tabular-nums",
            used > car.seats || cargo.tooMany ? "bg-destructive/15 font-medium text-destructive" : "bg-muted",
          )}
          title={cargo.overflow ? `A cucc miatt legfeljebb ${cargo.maxPeople} ember fér el` : undefined}
        >
          {used}/{cargo.overflow ? cargo.maxPeople : car.seats} ülés
        </span>
        <OpForm fields={{ op: "removeCar", eventCarId: car.eventCarId }}>
          <Button type="submit" variant="ghost" size="icon-sm" aria-label="Autó levétele">
            <Trash2 />
          </Button>
        </OpForm>
      </div>
      <SeatMap car={car} people={used} cargo={cargo} />
      {cargo.overflow > 0 && (
        <p
          className={cn(
            "flex gap-1.5 rounded-md px-2 py-1.5 text-xs",
            cargo.tooMany ? "bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300" : "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
          )}
          data-testid="cargo-warning"
        >
          <AlertTriangle className="mt-px size-3.5 shrink-0" />
          <span>
            A cucc nagyjából {cargo.cargoSeats.toLocaleString("hu-HU")} ülésnyi, a csomagtartóba {car.trunkSlots} fér: {cargo.overflow} ülést
            elfoglal, így legfeljebb {cargo.maxPeople} ember fér el
            {cargo.tooMany ? ` (most ${used}). Érdemes kevesebb embert ültetni ide vagy átpakolni.` : "."}
          </span>
        </p>
      )}

      <Drop id={`driver:${car.eventCarId}`} className={cn("rounded-lg p-2", a.soft)}>
        <OpForm fields={{ op: "setDriver", eventCarId: car.eventCarId }} className="flex items-center gap-2">
          {car.driver ? (
            <Avatar name={car.driver.name} seed={car.driver.personId} pictureId={car.driver.pictureId} size="xs" />
          ) : null}
          <span className={cn("text-xs font-medium", a.text)}>Sofőr</span>
          <AutoSelect name="personId" defaultValue={car.driver?.personId ?? ""} key={car.driver?.personId ?? "none"} aria-label="Sofőr" className="bg-background">
            <option value="">– nincs –</option>
            {attending.map((p) => (
              <option key={p.personId} value={p.personId}>{p.name}</option>
            ))}
            <CandidateOptions />
          </AutoSelect>
        </OpForm>
        <p className="mt-1 text-xs text-muted-foreground">
          {leg === "out"
            ? car.direct
              ? `Egyenesen a helyszínre · indul ${t(s.start)} → helyszín ${t(s.end)}`
              : `Indul ${t(s.start)} → ${board.startLabel} ${t(s.practiceRoomAt)}`
            : car.direct
              ? `Helyszínről ${t(s.start)} → haza ~${t(s.end)}`
              : `Helyszínről ${t(s.start)} → próbaterem ${t(s.practiceRoomAt)} · sofőr haza ~${t(s.end)}`}
        </p>
      </Drop>

      <div className="flex flex-col gap-1.5">
        {car.passengers.map((p) => (
          <Chip key={p.personId} id={`person:${p.personId}`}>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex items-center gap-1.5">
                <Avatar name={p.name} seed={p.personId} pictureId={p.pictureId} size="xs" />
                <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                {p.stop !== "none" && <span className="font-mono text-xs text-muted-foreground tabular-nums">{t(p.at)}</span>}
                <OpForm fields={{ op: "placePerson", eventId, leg, personId: p.personId, eventCarId: "" }}>
                  <Button type="submit" variant="ghost" size="icon-xs" aria-label={`${p.name} kivétele`}>
                    <X />
                  </Button>
                </OpForm>
              </div>
              {!p.seatId.startsWith("tmp-") && (
                <OpForm fields={{ op: "setStop", seatId: p.seatId }}>
                  <AutoSelect name="stop" defaultValue={p.stop} key={p.stop} className="h-7 text-xs" aria-label={`${p.name}: hol száll be/ki`}>
                    {(["none", "home", "enroute"] as const).map((k) => (
                      <option key={k} value={k}>{stopLabel[leg][k]}</option>
                    ))}
                  </AutoSelect>
                </OpForm>
              )}
            </div>
          </Chip>
        ))}
        <OpForm fields={{ op: "placePerson", eventId, leg, eventCarId: car.eventCarId, role: "passenger" }}>
          <AutoSelect name="personId" defaultValue="" key={car.passengers.length} aria-label="Utas hozzáadása" className="text-muted-foreground">
            <option value="">+ utas</option>
            {board.poolPeople.map((p) => (
              <option key={p.personId} value={p.personId}>{p.name}</option>
            ))}
            <CandidateOptions />
          </AutoSelect>
        </OpForm>
      </div>

      <div className="flex flex-col gap-1.5 border-t pt-2">
        {car.bundles.map((b) => (
          <Chip key={b.bundleId} id={`bundle:${b.bundleId}`} className="border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30">
            <Avatar kind="bundle" name={b.name} pictureId={b.pictureId} size="xs" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate">{b.name}</span>
              {b.hint && (
                <span className={b.warn ? "truncate text-xs text-amber-800 dark:text-amber-400" : "truncate text-xs text-muted-foreground"}>
                  {b.hint}
                </span>
              )}
            </span>
            <SizeBadge size={b.size} />
            <OpForm fields={{ op: "placeBundle", eventId, leg, bundleId: b.bundleId, eventCarId: "" }}>
              <Button type="submit" variant="ghost" size="icon-xs" aria-label={`${b.name} kivétele`}>
                <X />
              </Button>
            </OpForm>
          </Chip>
        ))}
        {board.poolBundles.length + board.broughtBy.length + board.otherBundles.length > 0 || otherCars.length ? (
          <OpForm fields={{ op: "placeBundle", eventId, leg, eventCarId: car.eventCarId }}>
            <AutoSelect name="bundleId" defaultValue="" key={car.bundles.length} aria-label="Cucc hozzáadása" className="text-muted-foreground">
              <option value="">+ cucc</option>
              {board.poolBundles.map((b) => (
                <option key={b.bundleId} value={b.bundleId}>{b.name}</option>
              ))}
              {board.broughtBy.map((b) => (
                <option key={b.bundleId} value={b.bundleId}>{b.name} ({b.personName} hozza)</option>
              ))}
              {otherCars.flatMap((o) =>
                o.bundles.map((b) => (
                  <option key={b.bundleId} value={b.bundleId}>{b.name} ({o.plate} autóból)</option>
                )),
              )}
              {board.otherBundles.length > 0 && (
                <optgroup label="Nincs a listán">
                  {board.otherBundles.map((b) => (
                    <option key={b.bundleId} value={b.bundleId}>{b.name}</option>
                  ))}
                </optgroup>
              )}
            </AutoSelect>
          </OpForm>
        ) : null}
        {cargo.unknown > 0 && (
          <p className="text-xs text-muted-foreground">{cargo.unknown} cucc méretét nem adtátok meg, azt nem számoltuk a helynél.</p>
        )}
      </div>
      {car.routeNote && <p className="text-xs text-amber-800 dark:text-amber-400">{car.routeNote}</p>}
    </Drop>
  );
}

function BoardView({ board: serverBoard, eventId, attending }: { board: Board; eventId: string; attending: Person[] }) {
  const [board, addMove] = useOptimistic(serverBoard, applyMove);
  const candidates = useContext(CandidatesContext);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
  );

  function onDragEnd(e: DragEndEvent) {
    if (!e.over) return;
    const [kind, id] = String(e.active.id).split(":");
    const [dropKind, dropId] = String(e.over.id).split(":");
    let move: Move;
    let fields: Record<string, string>;
    if (kind === "person") {
      const to = dropKind === "pool" ? null : { eventCarId: dropId, role: dropKind === "driver" ? ("driver" as const) : ("passenger" as const) };
      move = { kind: "person", personId: id, to };
      fields = { op: "placePerson", eventId, leg: board.leg, personId: id, eventCarId: to?.eventCarId ?? "", role: to?.role ?? "passenger" };
    } else {
      const to = dropKind === "pool" ? null : dropId;
      move = { kind: "bundle", bundleId: id, to };
      fields = { op: "placeBundle", eventId, leg: board.leg, bundleId: id, eventCarId: to ?? "" };
    }
    run(fields, move);
  }

  function run(fields: Record<string, string>, base: Move | null = moveOf(fields)) {
    // Someone not on the event yet: name them in the optimistic move (they are not in the pool).
    const candidate = base?.kind === "person" ? candidates.find((x) => x.personId === base.personId) : undefined;
    const move: Move | null = base?.kind === "person" && candidate ? { ...base, name: candidate.name } : base;
    startTransition(async () => {
      if (move) addMove(move);
      const res = await boardAction(fd(fields));
      setError(res.error ?? null);
    });
  }

  return (
    <RunContext.Provider value={run}>
    <DndContext id={`board-${eventId}-${board.leg}`} sensors={sensors} onDragEnd={onDragEnd}>
      <p className={cn("mb-1 h-4 text-xs text-muted-foreground transition-opacity", pending ? "opacity-100" : "opacity-0")} aria-live="polite">
        {pending ? "Mentés, menetidők számolása…" : ""}
      </p>
      {error && <p className="mb-2 text-sm text-destructive">{error}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {board.cars.map((c) => (
          <CarCard key={c.eventCarId} car={c} board={board} eventId={eventId} attending={attending} />
        ))}
        {board.availableCars.length > 0 && (
          <OpForm fields={{ op: "addCar", eventId, leg: board.leg }} className="flex min-h-20 items-center rounded-xl border-2 border-dashed p-3">
            <AutoSelect name="carId" defaultValue="" aria-label="Autó hozzáadása">
              <option value="">+ autó hozzáadása</option>
              {board.availableCars.map((c) => (
                <option key={c.carId} value={c.carId}>{c.plate} ({c.ownerName})</option>
              ))}
            </AutoSelect>
          </OpForm>
        )}
      </div>

      <Drop id="pool:" className="mt-3 rounded-xl border border-dashed p-3">
        <div className="mb-2 text-xs font-medium text-muted-foreground">Nincs beosztva</div>
        <div className="flex flex-wrap gap-1.5">
          {board.poolPeople.map((p) => (
            <Chip key={p.personId} id={`person:${p.personId}`}>
              <Avatar name={p.name} seed={p.personId} pictureId={p.pictureId} size="xs" /> {p.name}
            </Chip>
          ))}
          {board.poolBundles.map((b) => (
            <Chip key={b.bundleId} id={`bundle:${b.bundleId}`} className="border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30">
              <Avatar kind="bundle" name={b.name} pictureId={b.pictureId} size="xs" /> {b.name}
              <SizeBadge size={b.size} />
              {b.where && <span className="text-xs text-muted-foreground">· {b.where}</span>}
            </Chip>
          ))}
          {!board.poolPeople.length && !board.poolBundles.length && (
            <span className="text-sm text-muted-foreground">Mindenki és minden cucc be van osztva.</span>
          )}
        </div>
        {board.broughtBy.length > 0 && (
          <ul className="mt-2 text-xs text-muted-foreground">
            {board.broughtBy.map((b) => (
              <li key={b.bundleId} data-brought={b.bundleId}>
                <span className="mr-1 inline-block size-2 rounded-full bg-amber-500" />
                {b.name}: {b.personName} hozza
              </li>
            ))}
          </ul>
        )}
      </Drop>
      {board.instructions.length > 0 && (
        <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/40">
          <div className="mb-1 font-medium">Átpakolás indulás előtt</div>
          <ul className="list-disc pl-5">
            {board.instructions.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}
    </DndContext>
    </RunContext.Provider>
  );
}

export function CarBoards({
  eventId,
  boards,
  endMode,
  returnMode,
  attending,
  candidates = [],
  initialLeg = "out",
}: {
  eventId: string;
  initialLeg?: Leg;
  boards: { out: Board; back: Board };
  endMode: "return" | "continue";
  returnMode: "mirror" | "custom";
  attending: Person[];
  candidates?: Candidate[];
}) {
  const [leg, setLeg] = useState<Leg>(initialLeg);
  const showBack = endMode === "return";
  return (
    <CandidatesContext.Provider value={candidates}>
    <section className="mt-6">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <SectionTitle icon={CarIcon} color="emerald">Autók</SectionTitle>
        {showBack && (
          <div className="ml-auto flex rounded-lg border p-0.5 text-sm">
            {(["out", "back"] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLeg(l)}
                className={cn("rounded-md px-3 py-1", leg === l ? (l === "out" ? "bg-sky-600 text-white" : "bg-indigo-600 text-white") : "text-muted-foreground hover:bg-muted")}
              >
                {l === "out" ? "Odaút" : "Visszaút"}
              </button>
            ))}
          </div>
        )}
      </div>
      {leg === "back" && showBack && (
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {returnMode === "mirror" ? "A visszaút az odaút tükre – ha itt módosítasz, külön életet kezd." : "A visszaút egyedi."}
          <OpForm fields={{ op: "mirrorReturn", eventId }}>
            <Button type="submit" variant="outline" size="sm">Odaút alapján</Button>
          </OpForm>
          <OpForm fields={{ op: "clearReturn", eventId }}>
            <Button type="submit" variant="outline" size="sm">Újrakezdés üresen</Button>
          </OpForm>
        </div>
      )}
      <p className="mb-2 text-xs text-muted-foreground">
        Húzd az embereket és cuccokat az autókba (a fogantyúnál), vagy használd a legördülőket.
        {leg === "out" ? " Útközbeni felvétel a teljes menetet hosszabbítja, otthoni felvétel csak a sofőr indulását." : ""}
      </p>
      <BoardView key={leg} board={boards[leg === "back" && showBack ? "back" : "out"]} eventId={eventId} attending={attending} />
    </section>
    </CandidatesContext.Provider>
  );
}
