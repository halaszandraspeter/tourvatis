"use client";

import { createContext, useContext, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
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
import { AlertTriangle, Car as CarIcon, GripVertical, Package, Plus, SteeringWheel, Trash2, X } from "lucide-react";
import { DialogFrame } from "@/components/modal";
import { useDialog } from "@/components/use-dialog";
import { NativeSelect } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/avatar";
import { SizeBadge } from "@/components/size-badge";
import type { Board, BoardBundle, BoardCar, BoardPerson, PoolPerson } from "@/lib/events";
import { cargoInfo, type CargoInfo } from "@/lib/cargo";
import { ACCENTS } from "@/lib/colors";
import { stopLabel, travelModeLabel, travelModes, type TravelMode } from "@/lib/labels";
import { modeIcon } from "@/components/travel-mode";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { boardAction, boardFormAction } from "./board-actions";
import { PickDialog } from "@/components/pick-dialog";

type Person = BoardPerson;
/** Active people not coming yet; choosing one in a car adds them to the event. */
type Candidate = Person & { crew: boolean };
const CandidatesContext = createContext<Candidate[]>([]);

type Move =
  | { kind: "person"; personId: string; name?: string; to: { eventCarId: string; role: "driver" | "passenger" } | null }
  | { kind: "bundle"; bundleId: string; to: string | null }
  | { kind: "clearDriver"; eventCarId: string }
  | { kind: "removeCar"; eventCarId: string }
  | { kind: "addCar"; pick: string }
  | { kind: "setStop"; seatId: string; stop: "none" | "home" | "enroute" }
  | { kind: "many"; moves: Move[] };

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
      return f.pick ? { kind: "addCar", pick: f.pick } : null;
    case "setStop":
      return { kind: "setStop", seatId: f.seatId, stop: f.stop as "none" | "home" | "enroute" };
    case "placePeople":
      return { kind: "many", moves: f.personIds.split(",").map((personId) => ({ kind: "person", personId, to: { eventCarId: f.eventCarId, role: "passenger" } })) };
    case "placeBundles":
      return { kind: "many", moves: f.bundleIds.split(",").map((bundleId) => ({ kind: "bundle", bundleId, to: f.eventCarId })) };
    default:
      return null;
  }
}

/** Optimistic version of the server's board operations (times are refreshed by the server). */
function applyMove(board: Board, m: Move): Board {
  if (m.kind === "many") return m.moves.reduce(applyMove, board);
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
      poolBundles: [...board.poolBundles, ...c.bundles.map((b) => ({ bundleId: b.bundleId, name: b.name, size: b.size, pictureId: b.pictureId, container: b.container, contents: b.contents, inside: b.inside }))],
    };
  }
  if (m.kind === "addCar") {
    const [what, id] = m.pick.split(":");
    const info =
      what === "car"
        ? board.availableCars.find((c) => c.carId === id)
        : (() => {
            const p = board.ownCarDrivers.find((x) => x.personId === id);
            return p ? { carId: id, plate: `${p.name} autója`, color: "slate" as const } : undefined;
          })();
    if (!info) return board;
    const placeholder: BoardCar = {
      eventCarId: `tmp-${id}`,
      carId: what === "car" ? id : null,
      plate: what === "car" ? info.plate : null,
      name: info.plate,
      model: null,
      seats: 0,
      trunkSlots: 0,
      carry: [],
      color: info.color,
      pictureId: null,
      driver: null,
      direct: false,
      passengers: [],
      bundles: [],
      schedule: { start: null, end: null, stops: [], direct: false },
      routeNote: null,
    };
    return { ...board, cars: [...cars, placeholder], availableCars: board.availableCars.filter((c) => c.carId !== id) };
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
  let bundle: BoardBundle | undefined =
    board.poolBundles.find((b) => b.bundleId === m.bundleId) ??
    board.otherBundles.find((b) => b.bundleId === m.bundleId) ??
    [...(board.keepable?.cameBack ?? []), ...(board.keepable?.other ?? [])].find((b) => b.bundleId === m.bundleId);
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
  const keepable = board.keepable && {
    cameBack: board.keepable.cameBack.filter((b) => b.bundleId !== m.bundleId),
    other: board.keepable.other.filter((b) => b.bundleId !== m.bundleId),
  };
  // Going home: gear taken out of a car is not "unassigned", it just stays at the practice room.
  if (board.moveType === "disperse") poolBundles = poolBundles.filter((b) => b.bundleId !== m.bundleId);
  return { ...board, cars, poolBundles, otherBundles, keepable };
}

function fd(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

/**
 * Board changes run one after another (across every board on the page): two at once would
 * recompute the same event in parallel. A failed request releases the queue and shows an error.
 */
let queue: Promise<unknown> = Promise.resolve();
function enqueue(op: () => Promise<{ error?: string }>): Promise<{ error?: string }> {
  const next = queue.then(op, op).catch(() => ({ error: "A mentés nem sikerült, próbáld újra (vagy töltsd újra az oldalt)." }));
  queue = next;
  return next;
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

/** Ways to get there on your own (no "car without a plate": that's a registered car or nothing). */
const OWN_WAYS: TravelMode[] = ["WALK", "BICYCLE", "TRANSIT", "TWO_WHEELER"];

/**
 * A person in the Gyülekezés / Hazaindulás pool: tap to set how they come — with their own
 * registered car (adds that car with them driving), or on foot / bike / public transport / motor.
 */
function PersonSetup({ stepId, person }: { stepId: string; person: PoolPerson }) {
  const run = useContext(RunContext);
  const dialog = useDialog();
  const { open, close } = dialog;
  const mode = person.mode ?? null;
  const row = "flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-muted";
  return (
    <>
      <button type="button" onClick={open} className="flex min-w-0 flex-1 items-center gap-1.5 text-left" aria-label={`${person.name}: hogyan jön?`} data-testid="setup-person">
        <Avatar name={person.name} seed={person.personId} pictureId={person.pictureId} size="xs" />
        <span className="min-w-0 flex-1 truncate font-medium">{person.name}</span>
        {mode && person.time && <span className="text-xs text-muted-foreground tabular-nums">· {formatTime(person.time)}</span>}
        {mode && !person.time && person.note && <span className="text-xs text-amber-800 dark:text-amber-400">· {person.note}</span>}
      </button>
      <DialogFrame dialog={dialog} title={`${person.name}: hogyan jön?`} testId="setup-sheet">
        <ul className="p-2">
          {(person.ownCars ?? []).map((c) => (
            <li key={c.carId}>
              <button
                type="button"
                data-choice={`car:${c.plate}`}
                className={row}
                onClick={() => {
                  run?.({ op: "addCar", stepId, pick: `car:${c.carId}` });
                  close();
                }}
              >
                <CarIcon className="size-5 shrink-0" aria-hidden />
                <span className="flex flex-col">
                  Saját autójával
                  <span className={cn("w-fit rounded px-1.5 font-mono text-xs", ACCENTS[c.color].soft, ACCENTS[c.color].text)}>{c.plate}</span>
                </span>
              </button>
            </li>
          ))}
          {OWN_WAYS.map((m) => {
            const Icon = modeIcon[m];
            const on = m === mode;
            return (
              <li key={m}>
                <button
                  type="button"
                  data-choice={m}
                  className={cn(row, on && "bg-primary/10 font-medium text-primary")}
                  onClick={() => {
                    if (!on) run?.({ op: "setMode", stepId, personId: person.personId, mode: m });
                    close();
                  }}
                >
                  <Icon className="size-5 shrink-0" aria-hidden /> {travelModeLabel[m]}
                </button>
              </li>
            );
          })}
          {mode && (
            <li>
              <button
                type="button"
                data-choice="none"
                className={cn(row, "text-muted-foreground")}
                onClick={() => {
                  run?.({ op: "setMode", stepId, personId: person.personId, mode: "" });
                  close();
                }}
              >
                <X className="size-5 shrink-0" aria-hidden /> Még nincs eldöntve
              </button>
            </li>
          )}
        </ul>
      </DialogFrame>
    </>
  );
}

/** "+ autó hozzáadása": the cars not used in this move, in a popup; tapping one adds it. */
function AddCar({ board, showButton = true }: { board: Board; showButton?: boolean }) {
  const run = useContext(RunContext);
  const dialog = useDialog();
  const { open, close } = dialog;
  return (
    // A real form (op=addCar + the move's step) under the popup, like the other board actions.
    <OpForm fields={{ op: "addCar", stepId: board.stepId, pick: "" }} className="contents">
      {showButton && board.availableCars.length > 0 && (
      <button
        type="button"
        onClick={open}
        className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed p-3 text-sm font-medium text-muted-foreground hover:bg-muted/40"
        data-testid="add-car"
      >
        <Plus className="size-4" aria-hidden /> autó hozzáadása
      </button>
      )}
      <DialogFrame dialog={dialog} title="Melyik autó?" testId="add-car-sheet">
        <ul data-scroll className="max-h-[60vh] overflow-y-auto overscroll-contain p-2 max-sm:max-h-[55dvh]">
          {board.availableCars.map((c) => (
            <li key={c.carId}>
              <button
                type="button"
                data-choice={c.plate}
                data-car={c.carId}
                onClick={() => {
                  run?.({ op: "addCar", stepId: board.stepId, pick: `car:${c.carId}` });
                  close();
                }}
                className="flex min-h-14 w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-muted"
              >
                <span className={cn("flex size-9 items-center justify-center rounded-md border", ACCENTS[c.color].soft, ACCENTS[c.color].text, ACCENTS[c.color].border)}>
                  <CarIcon className="size-5" aria-hidden />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className={cn("w-fit rounded px-1.5 font-mono text-base tracking-wide", ACCENTS[c.color].soft, ACCENTS[c.color].text)}>{c.plate}</span>
                  <span className="pl-1.5 text-xs text-muted-foreground">{c.ownerName}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </DialogFrame>
    </OpForm>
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
      {Array.from({ length: Math.ceil(car.trunkSlots) }, (_, i) => {
        // A half-seat boot ends in a half-width box.
        const part = Math.min(1, car.trunkSlots - i);
        const fill = Math.max(0, Math.min(1, (inTrunk - i) / part));
        return (
          <span key={`t${i}`} className={cn("relative h-3.5 overflow-hidden rounded-sm border border-amber-400/70", part < 1 ? "w-2" : "w-3.5")}>
            <span className="absolute inset-y-0 left-0 bg-amber-300 dark:bg-amber-600" style={{ width: `${fill * 100}%` }} />
          </span>
        );
      })}
    </div>
  );
}

/** What a vehicle does in this move, in one line. */
function routeLine(board: Board, car: BoardCar) {
  // Everyone arrives together and the destination is on the timeline: just when the car leaves.
  const s = car.schedule;
  if (board.moveType === "gather" && car.direct) return `Egyenesen a helyszínre · indul ${t(s.start)}`;
  void board;
  return `Indul ${t(s.start)}`;
}

function CarCard({ car, board }: { car: BoardCar; board: Board }) {
  const stepId = board.stepId;
  const run = useContext(RunContext);
  const candidates = useContext(CandidatesContext);
  const a = ACCENTS[car.color];
  if (car.eventCarId.startsWith("tmp-")) {
    return (
      <div className={cn("flex flex-col gap-2 rounded-xl border border-t-4 p-3 opacity-60", a.border)}>
        <div className="font-mono font-semibold tracking-wide">{car.name}</div>
        <div className="text-xs text-muted-foreground">Hozzáadás…</div>
      </div>
    );
  }
  const used = car.passengers.length + (car.driver ? 1 : 0);
  const cargo = cargoInfo(car, car.bundles.map((b) => b.size), used);
  const otherCarsAll = board.cars.filter((o) => o.eventCarId !== car.eventCarId && !o.eventCarId.startsWith("tmp-"));
  const otherCars = otherCarsAll.filter((o) => o.bundles.length);
  const stops = stopLabel[board.moveType] as Record<string, string>;
  // Going home: gear can stay in a car for next time.
  const keeping = board.moveType === "disperse";
  const gear = (board.gear || keeping) && car.carId != null;
  return (
    <Drop id={`car:${car.eventCarId}`} className={cn("flex flex-col gap-2 rounded-xl border border-t-4 bg-card p-3", a.border)}>
      <div className="flex items-start gap-2">
        <Avatar kind="car" name={car.name} pictureId={car.pictureId} color={car.color} size="md" />
        <div className="min-w-0 flex-1">
          <div className={cn("inline-block rounded px-1.5 font-semibold tracking-wide", car.plate && "font-mono", a.soft, a.text)}>{car.name}</div>
          <div className="truncate text-xs text-muted-foreground">{car.model ?? (car.carId ? "" : "rendszám nélkül")}</div>
        </div>
        <OpForm fields={{ op: "removeCar", eventCarId: car.eventCarId }}>
          <Button type="submit" variant="ghost" size="icon-sm" aria-label="Autó levétele">
            <Trash2 />
          </Button>
        </OpForm>
      </div>
      {car.carId && <SeatMap car={car} people={used} cargo={cargo} />}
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
            A cucc nagyjából {cargo.cargoSeats.toLocaleString("hu-HU")} ülésnyi, a csomagtartóba {car.trunkSlots.toLocaleString("hu-HU")} fér: {cargo.overflow} ülést
            elfoglal, így legfeljebb {cargo.maxPeople} ember fér el
            {cargo.tooMany ? ` (most ${used}). Érdemes kevesebb embert ültetni ide vagy átpakolni.` : "."}
          </span>
        </p>
      )}

      <div className="flex flex-col gap-1.5">
        {/* The driver is the first person card: same card, the car's colour behind it, a steering wheel.
            Set by dragging someone onto it. */}
        <Drop id={`driver:${car.eventCarId}`} className="rounded-lg">
          {car.driver ? (
            <Chip id={`person:${car.driver.personId}`} className={cn(a.soft, a.border)}>
              <div className="flex min-w-0 flex-1 flex-col gap-1" data-testid="driver">
                <div className="flex items-center gap-1.5">
                  <Avatar name={car.driver.name} seed={car.driver.personId} pictureId={car.driver.pictureId} size="xs" />
                  <span className="min-w-0 flex-1 truncate font-medium">{car.driver.name}</span>
                  <span className={cn("inline-flex items-center gap-1 rounded-full bg-background/70 px-1.5 py-0.5 text-xs font-medium", a.text)}>
                    <SteeringWheel className="size-3.5" aria-hidden /> Sofőr
                  </span>
                  <OpForm fields={{ op: "setDriver", eventCarId: car.eventCarId, personId: "" }}>
                    <Button type="submit" variant="ghost" size="icon-xs" aria-label={`${car.driver.name} kivétele`}>
                      <X />
                    </Button>
                  </OpForm>
                </div>
                <span className="text-xs text-muted-foreground" data-testid="car-route">{routeLine(board, car)}</span>
              </div>
            </Chip>
          ) : (
            <div className={cn("flex items-center gap-1.5 rounded-lg border border-dashed px-2 py-1.5 text-sm", a.soft)} data-testid="driver">
              <SteeringWheel className={cn("size-4", a.text)} aria-hidden />
              <span className="text-muted-foreground">Sofőr: húzz ide valakit</span>
              <span className="sr-only" data-testid="car-route">{routeLine(board, car)}</span>
            </div>
          )}
        </Drop>
        {car.passengers.map((p) => (
          <Chip key={p.personId} id={`person:${p.personId}`}>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex items-center gap-1.5">
                <Avatar name={p.name} seed={p.personId} pictureId={p.pictureId} size="xs" />
                <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                {p.stop !== "none" && <span className="font-mono text-xs text-muted-foreground tabular-nums">{t(p.at)}</span>}
                <OpForm fields={{ op: "placePerson", stepId, personId: p.personId, eventCarId: "" }}>
                  <Button type="submit" variant="ghost" size="icon-xs" aria-label={`${p.name} kivétele`}>
                    <X />
                  </Button>
                </OpForm>
              </div>
              {p.fromCar && (
                <span className="text-xs text-sky-300" data-testid="from-car">átszáll ide: {p.fromCar} autóból</span>
              )}
              {!p.seatId.startsWith("tmp-") && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {/* Already riding with the band: they only stay or change car. */}
                  {p.rodeBand ? (
                    p.stop === "enroute" && <span className="text-xs text-muted-foreground">{stops.enroute}</span>
                  ) : (
                    <OpForm fields={{ op: "setStop", seatId: p.seatId }}>
                      <AutoSelect name="stop" defaultValue={p.stop} key={p.stop} className="h-7 text-xs" aria-label={`${p.name}: hol száll be/ki`}>
                        {Object.entries(stops).map(([k, label]) => (
                          <option key={k} value={k}>{label}</option>
                        ))}
                        {!(p.stop in stops) && <option value={p.stop}>{p.stop}</option>}
                      </AutoSelect>
                    </OpForm>
                  )}
                </div>
              )}
            </div>
          </Chip>
        ))}
        <PickDialog
          label="utas"
          title={`Utasok: ${car.name}`}
          testId="add-people"
          groups={[
            {
              title: POOL_TITLE[board.moveType],
              items: board.poolPeople.map((p) => ({
                id: p.personId,
                label: p.name,
                avatar: <Avatar name={p.name} seed={p.personId} pictureId={p.pictureId} size="xs" />,
              })),
            },
            {
              title: "Még nem jön – hozzáadás",
              items: candidates.map((p) => ({
                id: p.personId,
                label: p.name,
                sub: p.crew ? "stáb/vendég" : null,
                avatar: <Avatar name={p.name} seed={p.personId} pictureId={p.pictureId} size="xs" />,
              })),
            },
          ]}
          onConfirm={(personIds) => run?.({ op: "placePeople", stepId, eventCarId: car.eventCarId, personIds: personIds.join(",") })}
        />
      </div>

      {car.carry.length > 0 && (
        // Riders' home belongings: loaded when they get in (Gyülekezés), taken home (Hazaindulás).
        <div className="flex flex-col gap-1 border-t pt-2" data-testid="carry">
          <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
            {board.moveType === "gather" ? "Otthonról hozzák" : "Hazaviszik"}
          </span>
          <ul className="flex flex-wrap gap-1.5">
            {car.carry.map((x) => (
              <li key={`${x.owner}-${x.name}`} className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50/70 px-2 py-0.5 text-sm dark:border-amber-900 dark:bg-amber-950/30">
                <Package className="size-3.5 text-amber-600 dark:text-amber-400" aria-hidden />
                {x.name}
                <span className="text-xs text-muted-foreground">· {x.owner}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {gear && (
      <div className="flex flex-col gap-1.5 border-t pt-2" data-testid={keeping ? "keep-gear" : undefined}>
        {keeping && (
          <span className="text-xs font-medium text-amber-300">
            Az autóban marad{car.bundles.length ? "" : " – ha a következő alkalomra bent hagytok valamit"}
          </span>
        )}
        {car.bundles.map((b) => (
          <Chip key={b.bundleId} id={`bundle:${b.bundleId}`} className="border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30">
            <Avatar kind={b.container ? "container" : "bundle"} name={b.name} pictureId={b.pictureId} size="xs" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate">{b.name}</span>
              {b.container && (
                <span className="truncate text-xs text-muted-foreground" data-testid="container-contents">
                  {b.contents?.length ? `benne: ${b.contents.join(", ")}` : "üres csomag"}
                </span>
              )}
              {b.hint && (
                <span className={b.warn ? "truncate text-xs text-amber-800 dark:text-amber-400" : "truncate text-xs text-muted-foreground"}>
                  {b.hint}
                </span>
              )}
            </span>
            <SizeBadge size={b.size} />
            <OpForm fields={{ op: "placeBundle", stepId, bundleId: b.bundleId, eventCarId: "" }}>
              <Button type="submit" variant="ghost" size="icon-xs" aria-label={`${b.name} kivétele`}>
                <X />
              </Button>
            </OpForm>
          </Chip>
        ))}
        <PickDialog
          label="cucc"
          title={keeping ? `Bent marad: ${car.name}` : `Cucc: ${car.name}`}
          testId="add-gear"
          groups={keeping && board.keepable ? [
            {
              title: "Most jött vissza",
              items: board.keepable.cameBack.map((b) => ({ id: b.bundleId, label: b.name, avatar: <Avatar kind="bundle" name={b.name} pictureId={b.pictureId} size="xs" /> })),
            },
            {
              title: "Többi cucc",
              items: board.keepable.other.map((b) => ({ id: b.bundleId, label: b.name, avatar: <Avatar kind="bundle" name={b.name} pictureId={b.pictureId} size="xs" /> })),
            },
          ] : [
            {
              title: "Nincs beosztva",
              items: board.poolBundles.map((b) => ({
                id: b.bundleId,
                label: b.name,
                sub: [b.container ? `${b.contents?.length ?? 0} tárgy` : null, b.where].filter(Boolean).join(" · ") || null,
                avatar: <Avatar kind={b.container ? "container" : "bundle"} name={b.name} pictureId={b.pictureId} size="xs" />,
              })),
            },
            {
              title: "Valaki hozza otthonról",
              items: board.broughtBy.map((b) => ({ id: b.bundleId, label: b.name, sub: `${b.personName} hozza` })),
            },
            {
              title: "Másik autóból",
              items: otherCars.flatMap((o) =>
                o.bundles.map((b) => ({
                  id: b.bundleId,
                  label: b.name,
                  sub: o.name,
                  avatar: <Avatar kind="bundle" name={b.name} pictureId={b.pictureId} size="xs" />,
                })),
              ),
            },
            {
              title: "Nincs a listán",
              items: board.otherBundles
                .filter((b) => !b.inside?.length)
                .map((b) => ({
                  id: b.bundleId,
                  label: b.name,
                  sub: b.container ? `${b.contents?.length ?? 0} tárgy` : null,
                  avatar: <Avatar kind={b.container ? "container" : "bundle"} name={b.name} pictureId={b.pictureId} size="xs" />,
                })),
            },
            {
              title: "Csomagban lévő tárgyak (külön)",
              items: board.otherBundles
                .filter((b) => b.inside?.length)
                .map((b) => ({
                  id: b.bundleId,
                  label: b.name,
                  sub: `${b.inside!.join(", ")} csomagban`,
                  avatar: <Avatar kind="bundle" name={b.name} pictureId={b.pictureId} size="xs" />,
                })),
            },
          ]}
          onConfirm={(bundleIds) => run?.({ op: "placeBundles", stepId, eventCarId: car.eventCarId, bundleIds: bundleIds.join(",") })}
        />
        {cargo.unknown > 0 && (
          <p className="text-xs text-muted-foreground">{cargo.unknown} cucc méretét nem adtátok meg, azt nem számoltuk a helynél.</p>
        )}
      </div>
      )}
      {car.routeNote && <p className="text-xs text-amber-800 dark:text-amber-400">{car.routeNote}</p>}
    </Drop>
  );
}

const POOL_TITLE = { gather: "Még nincs beosztva", band: "Nincs beosztva", disperse: "Még nincs beosztva" } as const;

/**
 * Who goes in which car (and with which gear) in one move. Shown inside the move on the timeline.
 * A move still copied from another one becomes its own as soon as it is opened.
 */
export function MoveBoard({
  board: serverBoard,
  candidates = [],
}: {
  board: Board;
  /** kept for callers; drivers are set by dragging now */
  attending?: Person[];
  candidates?: Candidate[];
}) {
  const [board, addMove] = useOptimistic(serverBoard, applyMove);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const own = serverBoard.own;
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
      fields = { op: "placePerson", stepId: board.stepId, personId: id, eventCarId: to?.eventCarId ?? "", role: to?.role ?? "passenger" };
    } else {
      const to = dropKind === "pool" ? null : dropId;
      move = { kind: "bundle", bundleId: id, to };
      fields = { op: "placeBundle", stepId: board.stepId, bundleId: id, eventCarId: to ?? "" };
    }
    run(fields, move);
  }

  function run(fields: Record<string, string>, base: Move | null = moveOf(fields)) {
    // Someone not on the event yet: name them in the optimistic move (they are not in the pool).
    const named = (m: Move): Move => {
      if (m.kind === "many") return { ...m, moves: m.moves.map(named) };
      const candidate = m.kind === "person" ? candidates.find((x) => x.personId === m.personId) : undefined;
      return m.kind === "person" && candidate ? { ...m, name: candidate.name } : m;
    };
    const move: Move | null = base && named(base);
    startTransition(async () => {
      if (move) addMove(move);
      // One change at a time on the whole page: each waits for the one before it.
      const res = await enqueue(() => boardAction(fd(fields)));
      setError(res.error ?? null);
    });
  }

  return (
    <CandidatesContext.Provider value={candidates}>
    <RunContext.Provider value={run}>
    <DndContext id={`board-${board.stepId}`} sensors={sensors} onDragEnd={onDragEnd}>
      <div ref={root} className="flex flex-col gap-2" data-testid="move-board" data-move={board.moveType} data-step-id={board.stepId}>
      {board.sourceLabel && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {own ? `Saját beosztás („${board.sourceLabel}” alapján indult).` : `„${board.sourceLabel}” alapján, tükrözve – amíg itt nem módosítasz, követi a változásait.`}
          <OpForm fields={{ op: "copySource", stepId: board.stepId }}>
            <Button type="submit" variant="outline" size="sm">Újra „{board.sourceLabel}” alapján</Button>
          </OpForm>
          <OpForm fields={{ op: "clearMove", stepId: board.stepId }}>
            <Button type="submit" variant="outline" size="sm">Újrakezdés üresen</Button>
          </OpForm>
        </div>
      )}
      {board.warnings.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-lg bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" data-testid="move-warnings">
          {board.warnings.map((w) => (
            <li key={w} className="flex gap-1.5"><AlertTriangle className="mt-px size-3.5 shrink-0" /> {w}</li>
          ))}
        </ul>
      )}
      <p className={cn("h-4 text-xs text-muted-foreground transition-opacity", pending ? "opacity-100" : "opacity-0")} aria-live="polite">
        {pending ? "Mentés, menetidők számolása…" : ""}
      </p>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="grid gap-3">
        {board.cars.map((c) => (
          <CarCard key={c.eventCarId} car={c} board={board} />
        ))}
        {/* Gyülekezés / Hazaindulás: a car comes with its owner, chosen on the person. */}
        <AddCar board={board} showButton={board.moveType === "band"} />
      </div>

      <Drop id="pool:" className="rounded-xl border border-dashed p-3">
        <div className="mb-2 text-xs font-medium text-muted-foreground">{POOL_TITLE[board.moveType]}</div>
        {/* Gyülekezés / Hazaindulás: people not set up yet, then one card per way of travelling. */}
        {board.moveType !== "band" && board.poolPeople.length > 0 && (
          <div className="mb-2 flex flex-col gap-2" data-testid="own-way">
            {board.poolPeople.some((p) => !p.mode) && (
              <div className="flex flex-col gap-1.5" data-testid="not-set">
                {board.poolPeople
                  .filter((p) => !p.mode)
                  .map((p) => (
                    <Chip key={p.personId} id={`person:${p.personId}`}>
                      <PersonSetup stepId={board.stepId} person={p} />
                    </Chip>
                  ))}
              </div>
            )}
            {travelModes
              .filter((m) => board.poolPeople.some((p) => p.mode === m))
              .map((m) => {
                const Icon = modeIcon[m];
                return (
                  <div key={m} className="rounded-xl border bg-card p-2.5 shadow-xs" data-mode={m}>
                    <div className="mb-1.5 flex items-center gap-2 text-sm font-medium">
                      <span className="flex size-7 items-center justify-center rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300">
                        <Icon className="size-4" aria-hidden />
                      </span>
                      {travelModeLabel[m]}
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {board.poolPeople
                        .filter((p) => p.mode === m)
                        .map((p) => (
                          <Chip key={p.personId} id={`person:${p.personId}`}>
                            <PersonSetup stepId={board.stepId} person={p} />
                          </Chip>
                        ))}
                    </div>
                  </div>
                );
              })}
          </div>
        )}
        <div className="flex flex-wrap gap-1.5">
          {board.moveType === "band" &&
            board.poolPeople.map((p) => (
              <Chip key={p.personId} id={`person:${p.personId}`}>
                <Avatar name={p.name} seed={p.personId} pictureId={p.pictureId} size="xs" /> {p.name}
                {p.note && <span className="text-xs text-amber-800 dark:text-amber-400">· {p.note}</span>}
              </Chip>
            ))}
          {board.poolBundles.map((b) => (
            <Chip key={b.bundleId} id={`bundle:${b.bundleId}`} className="border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30">
              <Avatar kind={b.container ? "container" : "bundle"} name={b.name} pictureId={b.pictureId} size="xs" /> {b.name}
              <SizeBadge size={b.size} />
              {b.where && <span className="text-xs text-muted-foreground">· {b.where}</span>}
            </Chip>
          ))}
          {!board.poolPeople.length && !board.poolBundles.length && (
            <span className="text-sm text-muted-foreground">
              {board.moveType === "band" ? "Mindenki és minden cucc be van osztva." : "Mindenki autóval megy."}
            </span>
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
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/40">
          <div className="mb-1 font-medium">Átpakolás indulás előtt</div>
          <ul className="list-disc pl-5">
            {board.instructions.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}
      </div>
    </DndContext>
    </RunContext.Provider>
    </CandidatesContext.Provider>
  );
}
