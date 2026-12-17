"use client";

import { createContext, useContext, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CornerX } from "@/components/remove-corner";
import { AlertTriangle, Car as CarIcon, CheckCircle2, ChevronDown, GripVertical, House, MapPin, Package, SteeringWheel, Trash2, X } from "lucide-react";
import { AddressInput } from "@/components/address-input";
import { LiveTime, useReportBusy } from "@/components/busy";
import { GearPicture } from "@/components/gear-picture";
import { DialogFrame } from "@/components/modal";
import { useDialog } from "@/components/use-dialog";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/avatar";
import type { Board, BoardBundle, BoardCar, BoardPerson, BoardSeat, PoolPerson } from "@/lib/events";
import { cargoInfo, type CargoInfo } from "@/lib/cargo";
import { ACCENTS } from "@/lib/colors";
import { stopLabel, travelModeLabel, type TravelMode } from "@/lib/labels";
import { modeIcon } from "@/components/travel-mode";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { boardAction, boardFormAction } from "./board-actions";
import { PickDialog, type PickItem } from "@/components/pick-dialog";
import { useLongPress } from "@/components/use-long-press";
import { CarGearPicker } from "@/components/car-gear-picker";

type Person = BoardPerson;
/** Active people not coming yet; choosing one in a car adds them to the event. */
type Candidate = Person & { crew: boolean };
const CandidatesContext = createContext<Candidate[]>([]);

type Move =
  | { kind: "person"; personId: string; who?: Person; to: { eventCarId: string; role: "driver" | "passenger" } | null }
  | { kind: "bundle"; bundleId: string; to: string | null }
  | { kind: "clearDriver"; eventCarId: string }
  | { kind: "removeCar"; eventCarId: string }
  | { kind: "addCar"; pick: string }
  | { kind: "setStop"; seatId: string; stop: "none" | "home" | "enroute"; stopAddress?: string | null }
  /** a car's people in order: the first drives */
  | { kind: "arrange"; eventCarId: string; personIds: string[]; people?: Record<string, Person> }
  /** someone's thing kept at home: brought or left at home */
  | { kind: "bringHome"; bundleId: string; bring: boolean }
  /** their own way on this move: a way of travelling, their own car, or none ("") */
  | { kind: "ownWay"; personId: string; how: string }
  | { kind: "many"; moves: Move[] };

/** A car's people in list order: the driver first. */
const peopleOf = (car: BoardCar) => [...(car.driver ? [car.driver.personId] : []), ...car.passengers.map((p) => p.personId)];

/** Anyone on the board, by id (car, pool). */
function personOn(board: Board, personId: string): Person | undefined {
  for (const c of board.cars) {
    if (c.driver?.personId === personId) return c.driver;
    const p = c.passengers.find((x) => x.personId === personId);
    if (p) return p;
  }
  return board.poolPeople.find((p) => p.personId === personId);
}

/** The first person in a car drives: a car without a driver gets its first passenger. */
function fillDrivers(cars: BoardCar[]) {
  for (const c of cars) {
    if (c.driver || !c.passengers.length) continue;
    const [first, ...rest] = c.passengers;
    c.driver = { personId: first.personId, name: first.name, pictureId: first.pictureId };
    c.passengers = rest;
  }
}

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
      return { kind: "setStop", seatId: f.seatId, stop: f.stop as "none" | "home" | "enroute", stopAddress: f.stopAddress || null };
    case "arrangeCar":
      return { kind: "arrange", eventCarId: f.eventCarId, personIds: f.personIds.split(",") };
    case "placePeople":
      return { kind: "many", moves: f.personIds.split(",").map((personId) => ({ kind: "person", personId, to: { eventCarId: f.eventCarId, role: "passenger" } })) };
    case "placeBundles":
      return { kind: "many", moves: f.bundleIds.split(",").map((bundleId) => ({ kind: "bundle", bundleId, to: f.eventCarId })) };
    case "setOwnWay":
      return { kind: "ownWay", personId: f.personId, how: f.how };
    case "bringHome":
      return { kind: "bringHome", bundleId: f.bundleId, bring: f.bring === "1" };
    default:
      return null;
  }
}

/** Optimistic version of the server's board operations (times are refreshed by the server). */
function applyMove(board: Board, m: Move): Board {
  if (m.kind === "many") return m.moves.reduce(applyMove, board);
  if (m.kind === "bringHome") {
    return { ...board, cars: board.cars.map((c) => ({ ...c, carry: c.carry.map((x) => (x.bundleId === m.bundleId ? { ...x, bring: m.bring } : x)) })) };
  }
  if (m.kind === "ownWay") {
    // At once: into the box of that way (or their own car); the time follows from the server.
    const [what, carId] = m.how.split(":");
    const own = board.cars.find((c) => c.ownWay && c.driver?.personId === m.personId);
    let cars = board.cars;
    let pool = board.poolPeople;
    const person = pool.find((p) => p.personId === m.personId) ?? (own?.driver ? { ...own.driver } : undefined);
    if (!person) return board;
    if (own) cars = cars.filter((c) => c !== own);
    pool = pool.filter((p) => p.personId !== m.personId);
    if (what === "car") {
      const info = person.ownCars?.find((c) => c.carId === carId);
      const placeholder: BoardCar = {
        eventCarId: `tmp-own-${m.personId}`,
        carId,
        plate: info?.plate ?? null,
        name: info?.plate ?? "Autó",
        model: null,
        seats: 5,
        trunkSlots: 0,
        color: info?.color ?? "slate",
        pictureId: null,
        driver: person,
        direct: true,
        ownWay: true,
        locked: board.directSide === "there",
        passengers: [],
        bundles: [],
        carry: [],
        schedule: { start: null, end: null, stops: [], direct: true },
        routeNote: null,
      };
      return { ...board, cars: [...cars, placeholder], poolPeople: pool };
    }
    const next = what ? { ...person, own: true, mode: what as TravelMode, time: null, note: null } : { ...person, own: false, mode: null };
    return { ...board, cars, poolPeople: [...pool, next] };
  }
  const cars = board.cars.map((c) => ({ ...c, passengers: [...c.passengers], bundles: [...c.bundles] }));
  if (m.kind === "clearDriver") {
    const c = cars.find((x) => x.eventCarId === m.eventCarId);
    if (!c?.driver) return board;
    const pool = [...board.poolPeople, c.driver];
    c.driver = null;
    fillDrivers(cars);
    return { ...board, cars, poolPeople: pool };
  }
  if (m.kind === "removeCar") {
    const c = cars.find((x) => x.eventCarId === m.eventCarId);
    if (!c) return board;
    return {
      ...board,
      cars: cars.filter((x) => x !== c),
      poolPeople: [...board.poolPeople, ...(c.driver ? [c.driver] : []), ...c.passengers.map((p) => ({ personId: p.personId, name: p.name, pictureId: p.pictureId, color: p.color }))],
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
      ownWay: false,
      locked: false,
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
  if (m.kind === "arrange") {
    const target = cars.find((c) => c.eventCarId === m.eventCarId);
    if (!target) return board;
    const old = new Map(target.passengers.map((p) => [p.personId, p]));
    const who = (id: string): Person | undefined => personOn(board, id) ?? m.people?.[id];
    const order = m.personIds.filter((id) => who(id));
    const inList = new Set(order);
    // Out of the other cars and the pool; anyone the list no longer has goes back to the pool.
    for (const c of cars) {
      if (c === target) continue;
      if (c.driver && inList.has(c.driver.personId)) c.driver = null;
      c.passengers = c.passengers.filter((p) => !inList.has(p.personId));
    }
    const dropped = peopleOf(target).filter((id) => !inList.has(id)).map((id) => who(id)!);
    const [first, ...rest] = order.map((id) => who(id)!);
    target.driver = first ? { personId: first.personId, name: first.name, pictureId: first.pictureId, color: first.color } : null;
    target.passengers = rest.map(
      (p) => old.get(p.personId) ?? { seatId: `tmp-${p.personId}`, personId: p.personId, name: p.name, pictureId: p.pictureId, color: p.color, stop: "none", at: null, address: null },
    );
    fillDrivers(cars);
    const poolPeople = [...board.poolPeople.filter((p) => !inList.has(p.personId)), ...dropped];
    return { ...board, cars, poolPeople };
  }
  if (m.kind === "setStop") {
    for (const c of cars) c.passengers = c.passengers.map((p) => (p.seatId === m.seatId ? { ...p, stop: m.stop, stopAddress: m.stopAddress ?? null } : p));
    return { ...board, cars };
  }
  if (m.kind === "person") {
    let person: Person | undefined =
      board.poolPeople.find((p) => p.personId === m.personId) ?? m.who;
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
    const who = { personId: person.personId, name: person.name, pictureId: person.pictureId, color: person.color };
    if (!target) pool = [...pool, who];
    else if (m.to!.role === "driver") {
      if (target.driver) pool = [...pool, target.driver];
      target.driver = who;
    } else {
      target.passengers.push({ seatId: `tmp-${person.personId}`, ...who, stop: "none", at: null, address: null });
    }
    fillDrivers(cars);
    return { ...board, cars, poolPeople: pool };
  }
  let bundle: BoardBundle | undefined =
    board.poolBundles.find((b) => b.bundleId === m.bundleId) ??
    board.otherBundles.find((b) => b.bundleId === m.bundleId) ??
    board.hereBundles.find((b) => b.bundleId === m.bundleId) ??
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
const GoogleContext = createContext(false);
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

/**
 * On / off: this move follows the opposite one (e.g. Hazaindulás = Gyülekezés backwards).
 * On by default; any change on the card turns it off, switching it on copies the other one again.
 */
function MirrorSwitch({ board, own }: { board: Board; own: boolean }) {
  const run = useContext(RunContext);
  // Flips at once; the server's answer settles it.
  const [want, setWant] = useState<{ was: boolean; on: boolean } | null>(null);
  const on = want && want.was === own ? want.on : !own;
  const flip = () => {
    setWant({ was: own, on: !on });
    run?.({ op: "mirror", stepId: board.stepId, on: on ? "0" : "1" });
  };
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={flip}
      data-testid="mirror-switch"
      className="flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm"
    >
      <span className={cn("relative h-6 w-10 shrink-0 rounded-full transition-colors", on ? "bg-primary" : "bg-muted-foreground/30")} aria-hidden>
        <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left]", on ? "left-[1.125rem]" : "left-0.5")} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="font-medium">„{board.sourceLabel}” visszafelé</span>
        <span className="text-xs text-muted-foreground">{on ? "Követi a változásait. Ha itt módosítasz, kikapcsol." : "Saját beosztás. Bekapcsolva újra lemásolja."}</span>
      </span>
    </button>
  );
}


/** Ways to get there on your own (no "car without a plate": that's a registered car or nothing). */
const OWN_WAYS: TravelMode[] = ["WALK", "BICYCLE", "TRANSIT"];

/** Seats still free once the packed cucc takes what doesn't fit in the boot. */
function freeSeats(car: BoardCar, people: number) {
  const free = cargoInfo(car, car.bundles.map((b) => b.size), people).maxPeople - people;
  return free > 0 ? `még ${free} hely` : "nincs több hely";
}

/**
 * A person not in a car yet (or going their own way here): hold the card for a popup.
 * Közös úton: into one of this move's cars, or with their own car (others can get in).
 * Saját úton (before the concert: from home to this move's destination; after it: from here
 * home): with their own car, on foot, by bike or by public transport. That takes them out of
 * the moves it covers; if it undoes something there, the popup says what first.
 * Keyboard: Enter / Space.
 */
function PersonSetup({ board, person }: { board: Board; person: PoolPerson }) {
  const run = useContext(RunContext);
  const dialog = useDialog();
  const { open, close } = dialog;
  const [confirm, setConfirm] = useState<{ how: string; label: string } | null>(null);
  const hold = useLongPress(() => {
    setConfirm(null);
    open();
  });
  const stepId = board.stepId;
  const there = board.directSide === "there";
  const mode = person.own ? (person.mode ?? null) : null;
  // Their car came to the event: home in it (with others, or on their own), not in another car.
  const cars = person.carBound ? [] : board.cars.filter((c) => !c.eventCarId.startsWith("tmp-") && !c.locked);
  const title = there ? `${person.name}: hogyan jön?` : `${person.name}: hogyan megy haza?`;
  const row = "flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-muted";
  const head = "px-3 pt-2 pb-0.5 text-xs font-medium text-muted-foreground uppercase";
  const pick = (fields: Record<string, string>) => {
    run?.(fields);
    close();
  };
  const ownWay = (how: string, label: string) => {
    if (person.ownWayLoses?.length) return setConfirm({ how, label });
    pick({ op: "setOwnWay", stepId, personId: person.personId, how });
  };
  return (
    <>
      <div
        {...hold}
        role="button"
        tabIndex={0}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-md text-left select-none [-webkit-touch-callout:none] focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
        aria-label={`${title} (nyomd hosszan)`}
        data-testid="setup-person"
      >
        <Avatar name={person.name} seed={person.personId} pictureId={person.pictureId} color={person.color} size="card" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-1.5">
            <span className="min-w-0 flex-1 truncate font-medium">{person.name}</span>
            {mode && person.time && (
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                <LiveTime>{formatTime(person.time)}</LiveTime>
              </span>
            )}
          </span>
          {mode && !person.time && person.note && <span className="truncate text-xs text-amber-800 dark:text-amber-400">{person.note}</span>}
          {board.moveType !== "band" && person.origin && (
            <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground" data-testid="origin">
              <MapPin className="size-3 shrink-0" aria-hidden />
              <span className="truncate">{person.origin}</span>
            </span>
          )}
        </span>
      </div>
      <DialogFrame dialog={dialog} title={title} testId="setup-sheet">
        {confirm ? (
          <div className="flex flex-col gap-3 p-4" data-testid="own-way-confirm">
            <p className="text-sm">
              {person.name} saját úton {there ? `megy: ${board.toLabel}` : "megy haza"} ({confirm.label.toLowerCase()}). Ezzel ez törlődik:
            </p>
            <ul className="list-disc pl-5 text-sm">
              {person.ownWayLoses!.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="lg" onClick={() => setConfirm(null)}>
                Vissza
              </Button>
              <Button type="button" size="lg" data-testid="own-way-ok" onClick={() => pick({ op: "setOwnWay", stepId, personId: person.personId, how: confirm.how })}>
                Igen, saját úton
              </Button>
            </div>
          </div>
        ) : (
          <>
            <ul className="p-2">
              <li className={head}>Közös úton</li>
              {cars.map((c) => {
                const a = ACCENTS[c.color];
                const n = c.passengers.length + (c.driver ? 1 : 0);
                return (
                  <li key={c.eventCarId}>
                    <button
                      type="button"
                      data-choice={`into:${c.name}`}
                      className={row}
                      onClick={() => pick({ op: "placePerson", stepId, personId: person.personId, eventCarId: c.eventCarId, role: c.driver ? "passenger" : "driver" })}
                    >
                      <Avatar kind="car" name={c.name} pictureId={c.pictureId} color={c.color} size="md" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className={cn("w-fit rounded px-1.5 font-semibold tracking-wide", c.plate && "font-mono", a.soft, a.text)}>{c.name}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {c.driver ? `${c.driver.name} vezet · ${freeSeats(c, n)}` : "nincs sofőr – ő vezetne"}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
              {(person.ownCars ?? []).map((c) => (
                <li key={c.carId}>
                  <button type="button" data-choice={`car:${c.plate}`} className={row} onClick={() => pick({ op: "addCar", stepId, pick: `car:${c.carId}` })}>
                    <CarIcon className="size-5 shrink-0" aria-hidden />
                    <span className="flex flex-col">
                      Saját autójával, másokat is visz
                      <span className={cn("w-fit rounded px-1.5 font-mono text-xs", ACCENTS[c.color].soft, ACCENTS[c.color].text)}>{c.plate}</span>
                    </span>
                  </button>
                </li>
              ))}
              {!cars.length && !(person.ownCars ?? []).length && <li className="px-3 py-2 text-sm text-muted-foreground">Ezen az úton még nincs autó.</li>}
              <li className={head}>{there ? `Saját úton → ${board.toLabel}` : "Saját úton haza"}</li>
              {(person.ownCars ?? []).map((c) => (
                <li key={c.carId}>
                  <button type="button" data-choice={`own:${c.plate}`} className={row} onClick={() => ownWay(`car:${c.carId}`, `saját autóval, ${c.plate}`)}>
                    <CarIcon className="size-5 shrink-0" aria-hidden />
                    <span className="flex flex-col">
                      Saját autóval{there ? ", egyedül" : ""}
                      <span className={cn("w-fit rounded px-1.5 font-mono text-xs", ACCENTS[c.color].soft, ACCENTS[c.color].text)}>{c.plate}</span>
                    </span>
                  </button>
                </li>
              ))}
              {/* Their car came to the event: it goes home with them, so no other own way home. */}
              {person.carBound && !(person.ownCars ?? []).length && (
                <li className="px-3 py-2 text-sm text-muted-foreground">Az autója már úton van: haza is azzal megy.</li>
              )}
              {OWN_WAYS.filter(() => !person.carBound).map((m) => {
                const Icon = modeIcon[m];
                const on = m === mode;
                return (
                  <li key={m}>
                    <button
                      type="button"
                      data-choice={m}
                      className={cn(row, on && "bg-primary/10 font-medium text-primary")}
                      onClick={() => (on ? close() : ownWay(m, travelModeLabel[m]))}
                    >
                      <Icon className="size-5 shrink-0" aria-hidden /> {travelModeLabel[m]}
                    </button>
                  </li>
                );
              })}
              {person.own && (
                <li>
                  <button type="button" data-choice="none" className={cn(row, "text-muted-foreground")} onClick={() => pick({ op: "setOwnWay", stepId, personId: person.personId, how: "" })}>
                    <X className="size-5 shrink-0" aria-hidden /> Még nincs eldöntve
                  </button>
                </li>
              )}
            </ul>
            {/* Gyülekezés / Hazaindulás: where they start from / go home to, on this event. */}
            {board.moveType !== "band" && (
              <div className="border-t">
                <p className="px-5 pt-3 text-xs font-medium text-muted-foreground uppercase">{board.moveType === "gather" ? "Honnan indul" : "Hova megy haza"}</p>
                <OriginChoices stepId={stepId} person={person} onDone={close} />
              </div>
            )}
          </>
        )}
      </DialogFrame>
    </>
  );
}

/** What is being dragged, and where it is for now (shown while dragging; nothing is saved yet). */
type DragView = {
  /** people of each car (eventCarId → person ids, driver first) as they would be on release */
  lists: Record<string, string[]> | null;
  /** over nowhere it can be dropped: released, everything goes back */
  illegal: boolean;
};
const DragContext = createContext<DragView>({ lists: null, illegal: false });

/** A card that can be dragged (pool people, gear). While dragged it stays faded in place. */
function Chip({ id, children, className, disabled }: { id: string; children: ReactNode; className?: string; disabled?: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id, disabled });
  return (
    <div
      ref={setNodeRef}
      data-id={id}
      className={cn("relative flex min-h-11 items-center gap-1.5 rounded-lg border bg-background px-2 py-1.5 text-sm", isDragging && "opacity-40", className)}
    >
      {!disabled && (
        <span {...listeners} {...attributes} className="cursor-grab touch-none text-muted-foreground" aria-label="Húzd át">
          <GripVertical className="size-4" />
        </span>
      )}
      {children}
    </div>
  );
}

/** A person in a car's list: dragged up and down (the first one drives) or into another car. */
function PersonRow({ personId, children, className, disabled }: { personId: string; children: ReactNode; className?: string; disabled?: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: `person:${personId}`, disabled });
  return (
    <div
      ref={setNodeRef}
      data-id={`person:${personId}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "relative flex min-h-11 items-center gap-1.5 overflow-hidden rounded-lg border bg-background py-1.5 pr-12 pl-2 text-sm",
        isDragging && "opacity-40",
        className,
      )}
    >
      {!disabled && (
        <span {...listeners} {...attributes} className="cursor-grab touch-none text-muted-foreground" aria-label="Húzd át">
          <GripVertical className="size-4" />
        </span>
      )}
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

const GEAR_CARD = "rounded-xl border bg-card shadow-sm";

/** A piece of gear for the "+ cucc" picker: shown as a card. */
const gearItem = (b: BoardBundle, where?: string | null): PickItem => ({
  id: b.bundleId,
  label: b.name,
  sub: where ?? null,
  ownerId: b.ownerId,
  ownerName: b.ownerName,
  gear: { pictureId: b.pictureId ?? null, container: Boolean(b.container), size: b.size ?? null, contents: b.contentItems },
});

/** Long press on a piece of gear: which car it goes in (opened by the board). */
const GearMenuContext = createContext<(b: BoardBundle, from: string | null) => void>(() => {});

/** A gear card's body: hold it to choose a car. */
function GearHold({ b, from, sub, warn, disabled }: { b: BoardBundle; from: string | null; sub?: string | null; warn?: boolean; disabled?: boolean }) {
  const openMenu = useContext(GearMenuContext);
  const hold = useLongPress(() => openMenu(b, from));
  if (disabled)
    return (
      <span className="flex min-w-0 flex-1 items-center gap-1.5" data-testid="gear-hold">
        <GearLine b={b} sub={sub} warn={warn} />
      </span>
    );
  return (
    <span
      {...hold}
      role="button"
      tabIndex={0}
      aria-label={`${b.name}: melyik autóba? (nyomd hosszan)`}
      className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md select-none [-webkit-touch-callout:none] focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
      data-testid="gear-hold"
    >
      <GearLine b={b} sub={sub} warn={warn} />
    </span>
  );
}

/** A piece of gear on the board, like on the gear list: its picture (with size), the name, then where it is. */
function GearLine({ b, sub, warn }: { b: BoardBundle; sub?: string | null; warn?: boolean }) {
  return (
    <>
      <GearPicture pictureId={b.pictureId ?? null} name={b.name} kind={b.container ? "container" : "item"} size={b.size ?? null} className="size-12 rounded-md" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate font-medium">{b.name}</span>
        {sub && <span className={cn("truncate text-xs", warn ? "text-amber-800 dark:text-amber-400" : "text-muted-foreground")}>{sub}</span>}
      </span>
    </>
  );
}

/** An address from Google's suggestions (or typed, without Google): "Vissza" / "Mentés". */
function AddressForm({
  id,
  defaultAddress,
  onSave,
  onBack,
}: {
  id: string;
  defaultAddress?: string | null;
  onSave: (v: { address: string; lat: string; lng: string }) => void;
  onBack: () => void;
}) {
  const google = useContext(GoogleContext);
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-3 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const address = String(f.get("addrAddress") ?? "").trim();
        const lat = String(f.get("addrLat") ?? "");
        const lng = String(f.get("addrLng") ?? "");
        if (!address) return setErr("Adj meg egy címet.");
        if (google && (!lat || !lng)) return setErr("Válaszd ki a címet a javaslatok közül.");
        onSave({ address, lat, lng });
      }}
    >
      <AddressInput id={id} prefix="addr" googleEnabled={google} defaultAddress={defaultAddress} placeholder="Cím" />
      {err && <p className="text-sm text-destructive">{err}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="lg" onClick={onBack}>
          Vissza
        </Button>
        <Button type="submit" size="lg" data-testid="address-ok">
          Mentés
        </Button>
      </div>
    </form>
  );
}

/** What the event address of someone reads like: their home, or this event's own address. */
const originLabel = (p: { origin?: string | null }) => p.origin ?? "Otthon";

/**
 * The choices for where someone starts from (Gyülekezés) / goes home to (Hazaindulás) on this
 * event: their home address, or another one for this event only.
 */
function OriginChoices({ stepId, person, onDone, seatId }: { stepId: string; person: Person; onDone: () => void; seatId?: string }) {
  const run = useContext(RunContext);
  const [editing, setEditing] = useState(false);
  const row = "flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-muted";
  const save = (fields: Record<string, string>) => {
    run?.({ op: "setOrigin", stepId, personId: person.personId, ...(seatId ? { seatId } : {}), ...fields });
    setEditing(false);
    onDone();
  };
  if (editing)
    return <AddressForm id={`origin-${stepId}-${person.personId}`} defaultAddress={person.origin} onSave={save} onBack={() => setEditing(false)} />;
  return (
    <ul className="p-2" data-testid="origin-choices">
      <li>
        <button type="button" data-choice="home" className={cn(row, !person.origin && "bg-primary/10 font-medium text-primary")} onClick={() => (person.origin ? save({ address: "" }) : onDone())}>
          <House className="size-5 shrink-0" aria-hidden />
          <span className="flex min-w-0 flex-col">
            Otthon
            <span className="truncate text-xs font-normal text-muted-foreground">{person.home ?? "nincs lakcím megadva"}</span>
          </span>
        </button>
      </li>
      <li>
        <button type="button" data-choice="custom" className={cn(row, person.origin && "bg-primary/10 font-medium text-primary")} onClick={() => setEditing(true)}>
          <MapPin className="size-5 shrink-0" aria-hidden />
          <span className="flex min-w-0 flex-col">
            {person.origin ? "Másik cím ezen az eseményen" : "Másik cím…"}
            {person.origin && <span className="truncate text-xs font-normal text-muted-foreground">{person.origin}</span>}
          </span>
        </button>
      </li>
    </ul>
  );
}

/** A driver's address on the way there / home: a chip like a passenger's, tap to change. */
function OriginChip({ stepId, person, moveType }: { stepId: string; person: Person; moveType: Board["moveType"] }) {
  const dialog = useDialog();
  const question = moveType === "gather" ? "honnan indul?" : "hova megy haza?";
  return (
    <>
      <button
        type="button"
        onClick={dialog.open}
        className="inline-flex h-8 max-w-full min-w-0 items-center gap-1 rounded-md border bg-background/70 px-2 text-xs font-medium hover:bg-muted"
        aria-label={`${person.name}: ${question} (${originLabel(person)})`}
        data-testid="origin-chip"
      >
        {person.origin ? <MapPin className="size-3.5 shrink-0" aria-hidden /> : <House className="size-3.5 shrink-0" aria-hidden />}
        <span className="truncate">{originLabel(person)}</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      <DialogFrame dialog={dialog} title={`${person.name}: ${question}`} testId="origin-sheet">
        <OriginChoices stepId={stepId} person={person} onDone={dialog.close} />
      </DialogFrame>
    </>
  );
}

/**
 * Where a rider gets in (or out): at home, at the driver's, or at another address. A chip that
 * opens a popup; "Másik cím" takes an address from Google's suggestions.
 */
function StopButton({ seat, moveType, stepId }: { seat: BoardSeat; moveType: Board["moveType"]; stepId: string }) {
  const run = useContext(RunContext);
  const dialog = useDialog();
  const [custom, setCustom] = useState(false);
  const stops = stopLabel[moveType] as Record<string, string>;
  const ICONS: Record<string, typeof House> = { home: House, none: SteeringWheel, enroute: MapPin };
  // Gyülekezés / Hazaindulás: "Otthon" is their home, "Másik cím" this event's address for them
  // (the same one they start from / go home to on their own); a trip: a stop on the way.
  const homeMove = moveType !== "band";
  const atOrigin = homeMove && seat.stop === "home" && Boolean(seat.origin) && !seat.stopAddress;
  const otherAddress = seat.stopAddress ?? (atOrigin ? seat.origin! : null);
  const Icon = otherAddress ? MapPin : (ICONS[seat.stop] ?? MapPin);
  const label = otherAddress ?? stops[seat.stop] ?? seat.stop;
  // Getting there: where they get in; going home: where they get out.
  const question = moveType === "gather" ? "hol száll be?" : moveType === "disperse" ? "hol száll ki?" : "hol száll be / ki?";
  const row = "flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-muted";
  const done = () => {
    setCustom(false);
    dialog.close();
  };
  const set = (fields: Record<string, string>) => {
    run?.({ op: "setStop", seatId: seat.seatId, ...fields });
    done();
  };
  const setOrigin = (address: string, lat = "", lng = "") => {
    run?.({ op: "setOrigin", stepId, personId: seat.personId, seatId: seat.seatId, address, lat, lng });
    done();
  };
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setCustom(false);
          dialog.open();
        }}
        className="inline-flex h-8 max-w-full min-w-0 items-center gap-1 rounded-md border bg-background/70 px-2 text-xs font-medium hover:bg-muted"
        aria-label={`${seat.name}: ${question} (${label})`}
        data-testid="stop-button"
      >
        <Icon className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">{label}</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      <DialogFrame dialog={dialog} title={`${seat.name}: ${question}`} testId="stop-sheet">
        {!custom ? (
          <ul className="p-2">
            {Object.entries(stops).map(([k, l]) => {
              const KIcon = ICONS[k] ?? MapPin;
              const on = seat.stop === k && !otherAddress;
              return (
                <li key={k}>
                  <button
                    type="button"
                    data-choice={k}
                    className={cn(row, on && "bg-primary/10 font-medium text-primary")}
                    onClick={() => (on ? dialog.close() : homeMove && k === "home" ? setOrigin("") : set({ stop: k }))}
                  >
                    <KIcon className="size-5 shrink-0" aria-hidden /> {l}
                  </button>
                </li>
              );
            })}
            <li>
              <button type="button" data-choice="custom" className={cn(row, otherAddress && "bg-primary/10 font-medium text-primary")} onClick={() => setCustom(true)}>
                <MapPin className="size-5 shrink-0" aria-hidden />
                <span className="flex min-w-0 flex-col">
                  Másik cím
                  {otherAddress && <span className="truncate text-xs font-normal text-muted-foreground">{otherAddress}</span>}
                </span>
              </button>
            </li>
          </ul>
        ) : (
          <AddressForm
            id={`stop-${seat.seatId}`}
            defaultAddress={otherAddress}
            onBack={() => setCustom(false)}
            onSave={({ address, lat, lng }) =>
              homeMove ? setOrigin(address, lat, lng) : set({ stop: "enroute", stopAddress: address, stopLat: lat, stopLng: lng })
            }
          />
        )}
      </DialogFrame>
    </>
  );
}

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
  const drag = useContext(DragContext);
  const a = ACCENTS[car.color];
  const ids = drag.lists?.[car.eventCarId] ?? peopleOf(car);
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
  // Going home: gear can stay in a car for next time.
  const keeping = board.moveType === "disperse";
  const gear = (board.gear || keeping) && car.carId != null;
  return (
    <Drop
      id={`car:${car.eventCarId}`}
      className={cn("flex flex-col gap-2 rounded-xl border border-t-4 bg-card p-3", a.border, car.locked && "bg-muted/40 opacity-70 grayscale")}
    >
      <div className="flex items-start gap-2" data-own-way={car.ownWay ? (car.locked ? "locked" : "open") : undefined}>
        <Avatar kind="car" name={car.name} pictureId={car.pictureId} color={car.color} size="md" />
        <div className="min-w-0 flex-1">
          <div className={cn("inline-block rounded px-1.5 font-semibold tracking-wide", car.plate && "font-mono", a.soft, a.text)}>{car.name}</div>
          <div className="truncate text-xs text-muted-foreground">
            {car.model ?? (car.carId ? "" : "rendszám nélkül")}
          </div>
        </div>
        {/* An own car goes with its driver's own way: taking it off takes that back. */}
        <OpForm
          fields={
            car.ownWay && car.driver
              ? { op: "setOwnWay", stepId, personId: car.driver.personId, how: "" }
              : { op: "removeCar", eventCarId: car.eventCarId }
          }
        >
          <Button type="submit" variant="ghost" size="icon-sm" aria-label={car.ownWay ? "Saját út visszavonása" : "Autó levétele"}>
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
        {/* One list: the first person drives, the rest ride in this order. Drag to reorder. */}
        <SortableContext id={`list:${car.eventCarId}`} items={ids.map((i) => `person:${i}`)} strategy={verticalListSortingStrategy}>
          <div className="flex flex-col gap-1.5" data-testid="car-people">
            {ids.length === 0 && (
              <div className={cn("flex min-h-11 items-center gap-1.5 rounded-lg border border-dashed px-2 py-1.5 text-sm", a.soft)} data-testid="driver">
                <SteeringWheel className={cn("size-4", a.text)} aria-hidden />
                <span className="text-muted-foreground">Húzz ide valakit – az első lesz a sofőr</span>
                <span className="sr-only" data-testid="car-route">{routeLine(board, car)}</span>
              </div>
            )}
            {ids.map((pid, i) => {
              const person = personOn(board, pid) ?? candidates.find((c) => c.personId === pid);
              if (!person) return null;
              // Own car before the concert: its driver comes off with the car (the bin above).
              const remove = car.locked ? null : (
                <OpForm fields={{ op: "placePerson", stepId, personId: pid, eventCarId: "" }} className="contents">
                  <CornerX type="submit" label={`${person.name} kivétele`} />
                </OpForm>
              );
              // Picture over two lines; the name (and time) first, the role or where they get in second.
              if (i === 0)
                return (
                  <PersonRow key={pid} personId={pid} className={cn(a.soft, a.border)} disabled={car.locked}>
                    <Avatar name={person.name} seed={pid} pictureId={person.pictureId} color={person.color} size="card" />
                    <div className="flex min-w-0 flex-1 flex-col gap-1" data-testid="driver">
                      <div className="flex items-center gap-1.5">
                        {/* The driver: a steering wheel before the name. */}
                        <SteeringWheel className={cn("size-4 shrink-0", a.text)} aria-label="Sofőr" />
                        <span className="min-w-0 flex-1 truncate font-medium">{person.name}</span>
                        {/* When the car leaves: on the right, where a passenger card shows their pick-up time. */}
                        <span className="font-mono text-xs text-muted-foreground tabular-nums" title={routeLine(board, car)} data-testid="car-route">
                          <span className="sr-only">{routeLine(board, car)}</span>
                          <span aria-hidden><LiveTime>{t(car.schedule.start)}</LiveTime></span>
                        </span>
                      </div>
                      {board.moveType !== "band" && !pid.startsWith("tmp-") && !car.locked && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <OriginChip stepId={board.stepId} person={person} moveType={board.moveType} />
                        </div>
                      )}
                    </div>
                    {remove}
                  </PersonRow>
                );
              const p = car.passengers.find((x) => x.personId === pid);
              return (
                <PersonRow key={pid} personId={pid} disabled={car.locked}>
                  <Avatar name={person.name} seed={pid} pictureId={person.pictureId} color={person.color} size="card" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-center gap-1.5">
                      <span className="min-w-0 flex-1 truncate font-medium">{person.name}</span>
                      {p && p.stop !== "none" && (
                        <span className="font-mono text-xs text-muted-foreground tabular-nums">
                          <LiveTime>{t(p.at)}</LiveTime>
                        </span>
                      )}
                    </div>
                    {/* Gyülekezés / Hazaindulás: where they get in / out. On a trip they're with the team;
                        on the way back they can be dropped off at home (or elsewhere) instead. */}
                    {p && !p.seatId.startsWith("tmp-") && !car.locked && (board.moveType !== "band" || board.directSide === "back") && (
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <StopButton seat={p} moveType={board.moveType} stepId={board.stepId} />
                      </div>
                    )}
                    {p?.fromCar && (
                      <span className="text-xs text-sky-700 dark:text-sky-300" data-testid="from-car">átszáll ide: {p.fromCar} autóból</span>
                    )}
                  </div>
                  {remove}
                </PersonRow>
              );
            })}
          </div>
        </SortableContext>
        {!car.locked && (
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
                avatar: <Avatar name={p.name} seed={p.personId} pictureId={p.pictureId} color={p.color} size="xs" />,
              })),
            },
            {
              title: "Még nem jön – hozzáadás",
              items: candidates.map((p) => ({
                id: p.personId,
                label: p.name,
                sub: p.crew ? "stáb/vendég" : null,
                avatar: <Avatar name={p.name} seed={p.personId} pictureId={p.pictureId} color={p.color} size="xs" />,
              })),
            },
          ]}
          onConfirm={(personIds) => run?.({ op: "placePeople", stepId, eventCarId: car.eventCarId, personIds: personIds.join(",") })}
        />
        )}
      </div>

      {car.carry.length > 0 && (
        // Riders' home belongings: loaded when they get in (Gyülekezés), taken home (Hazaindulás).
        <div className="flex flex-col gap-1 border-t pt-2" data-testid="carry">
          <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
            {board.moveType === "gather" ? "Otthonról hozzák" : "Hazaviszik"}
          </span>
          {board.moveType === "gather" ? (
            // Tick what comes along; the rest stays at home. Ticked by default: what the concert needs.
            <ul className="flex flex-col">
              {car.carry.map((x) => (
                <li key={x.bundleId}>
                  <label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-md px-1 text-sm hover:bg-muted/60" data-testid="bring-home">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0 accent-amber-600"
                      checked={x.bring}
                      onChange={(e) => run?.({ op: "bringHome", stepId, bundleId: x.bundleId, bring: e.target.checked ? "1" : "0" })}
                    />
                    <Package className="size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
                    <span className={cn("min-w-0 truncate", !x.bring && "text-muted-foreground line-through")}>{x.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">· {x.owner}</span>
                    {x.needed === false && <span className="ml-auto shrink-0 text-xs text-muted-foreground">nem kell</span>}
                    {x.needed && !x.bring && <span className="ml-auto shrink-0 text-xs font-medium text-amber-700 dark:text-amber-400">kell a koncerten</span>}
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="flex flex-wrap gap-1.5">
              {car.carry.map((x) => (
                <li
                  key={`${x.owner}-${x.name}`}
                  className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50/70 px-2 py-0.5 text-sm dark:border-amber-900 dark:bg-amber-950/30"
                  title={`${x.name} · ${x.owner}`}
                >
                  <Package className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
                  {/* A long name is cut with "…" rather than widening the card. */}
                  <span className="min-w-0 truncate">{x.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">· {x.owner}</span>
                </li>
              ))}
            </ul>
          )}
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
          <Chip key={b.bundleId} id={`bundle:${b.bundleId}`} className={cn(GEAR_CARD, "overflow-hidden pr-12")} disabled={car.locked}>
            <GearHold b={b} from={car.eventCarId} sub={b.hint} warn={b.warn} disabled={car.locked} />
            {!car.locked && (
              <OpForm fields={{ op: "placeBundle", stepId, bundleId: b.bundleId, eventCarId: "" }} className="contents">
                <CornerX type="submit" label={`${b.name} kivétele`} />
              </OpForm>
            )}
          </Chip>
        ))}
        {!car.locked && (
        <CarGearPicker
          title={keeping ? `Bent marad: ${car.name}` : `Cucc: ${car.name}`}
          testId="add-gear"
          // Koncertre: the needed list (going home: what came back with us).
          concert={
            keeping && board.keepable
              ? board.keepable.cameBack.map((b) => gearItem(b))
              : [
                  ...board.poolBundles.map((b) => gearItem(b, b.where)),
                  ...board.broughtBy.map((b) => ({ id: b.bundleId, label: b.name, sub: `${b.personName} hozza`, gear: { pictureId: null, container: false, size: null } })),
                  ...otherCars.flatMap((o) => o.bundles.map((b) => gearItem(b, `${o.name} autóban`))),
                ]
          }
          // Minden: whatever is where this trip starts, not in this car yet.
          all={board.hereBundles.filter((b) => !car.bundles.some((x) => x.bundleId === b.bundleId)).map((b) => gearItem(b, b.where ? `${b.where} autóban` : null))}
          onConfirm={(bundleIds) => run?.({ op: "placeBundles", stepId, eventCarId: car.eventCarId, bundleIds: bundleIds.join(",") })}
        />
        )}
        {cargo.unknown > 0 && (
          <p className="text-xs text-muted-foreground">{cargo.unknown} cucc méretét nem adtátok meg, azt nem számoltuk a helynél.</p>
        )}
      </div>
      )}
      {car.routeNote && <p className="text-xs text-amber-800 dark:text-amber-400">{car.routeNote}</p>}
    </Drop>
  );
}

/** The cars a piece of gear can go in (the one it's in now marked), or back out of the cars. */
function GearCarChoice({ board, from, onPick }: { board: Board; from: string | null; onPick: (to: string | null) => void }) {
  const cars = board.cars.filter((c) => !c.eventCarId.startsWith("tmp-") && c.carId != null && !c.locked);
  const row = "flex min-h-14 w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-muted";
  return (
    <ul className="p-2">
      {cars.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">Ezen az úton még nincs autó.</li>}
      {cars.map((c) => {
        const a = ACCENTS[c.color];
        const here = c.eventCarId === from;
        const used = c.passengers.length + (c.driver ? 1 : 0);
        return (
          <li key={c.eventCarId}>
            <button type="button" className={cn(row, here && "bg-primary/10")} aria-current={here || undefined} data-choice={c.name} onClick={() => onPick(c.eventCarId)}>
              <Avatar kind="car" name={c.name} pictureId={c.pictureId} color={c.color} size="md" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={cn("w-fit rounded px-1.5 font-semibold tracking-wide", c.plate && "font-mono", a.soft, a.text)}>{c.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {[c.driver?.name, `${used} ember`, `${c.bundles.length} cucc`].filter(Boolean).join(" · ")}
                </span>
              </span>
              {here && <span className="text-xs font-medium text-primary">Itt van</span>}
            </button>
          </li>
        );
      })}
      {from && (
        <li>
          <button type="button" className={cn(row, "text-muted-foreground")} data-choice="none" onClick={() => onPick(null)}>
            <X className="size-5 shrink-0" aria-hidden /> Kivétel az autóból
          </button>
        </li>
      )}
    </ul>
  );
}

/** Every way of travelling, "Motor" too (old data), in the order the boxes are shown. */
const modes = Object.keys(travelModeLabel) as TravelMode[];

const POOL_TITLE = { gather: "Még nincs beosztva", band: "Nincs beosztva", disperse: "Még nincs beosztva" } as const;

/**
 * Who goes in which car (and with which gear) in one move. Shown inside the move on the timeline.
 * A move still copied from another one becomes its own as soon as it is opened.
 */
export function MoveBoard({
  board: serverBoard,
  candidates = [],
  googleEnabled = false,
}: {
  board: Board;
  /** addresses come from Google's suggestions (with coordinates) */
  googleEnabled?: boolean;
  /** kept for callers; drivers are set by dragging now */
  attending?: Person[];
  candidates?: Candidate[];
}) {
  const [board, addMove] = useOptimistic(serverBoard, applyMove);
  const [pending, startTransition] = useTransition();
  // The board changes at once; times elsewhere on the page show a spinner until the answer.
  useReportBusy(pending);
  const [error, setError] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // Long press on gear: "which car?".
  const gearDialog = useDialog();
  const [gearFor, setGearFor] = useState<{ b: BoardBundle; from: string | null } | null>(null);
  const openGearMenu = (b: BoardBundle, from: string | null) => {
    setGearFor({ b, from });
    gearDialog.open();
  };
  const own = serverBoard.own;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
  );

  // While dragging a person, the car lists as they would be on release (see DragView).
  const [drag, setDrag] = useState<{ id: string; lists: Record<string, string[]> | null; illegal: boolean } | null>(null);
  const snapshot = useRef<Record<string, string[]>>({});
  const lists = useRef<Record<string, string[]> | null>(null);
  const setLists = (next: Record<string, string[]> | null, illegal: boolean) => {
    lists.current = next;
    setDrag((d) => d && { ...d, lists: next, illegal });
  };
  const carOf = (personId: string) => Object.keys(lists.current ?? {}).find((k) => lists.current![k].includes(personId)) ?? null;

  /**
   * People land only in a car's list: on a person card (before or after it) or anywhere else on
   * the car (the nearest place in its list, e.g. just above the first one to make them the driver).
   * Gear lands on a car or back in the pool.
   */
  const collide: CollisionDetection = (args) => {
    const within = pointerWithin(args);
    if (!String(args.active.id).startsWith("person:")) return within.filter((c) => /^(car|pool):/.test(String(c.id)));
    const car = within.find((c) => String(c.id).startsWith("car:"));
    if (!car) return [];
    const inCar = new Set((lists.current?.[String(car.id).slice(4)] ?? []).map((id) => `person:${id}`));
    const hit = within.find((c) => inCar.has(String(c.id)));
    if (hit) return [hit];
    const y = args.pointerCoordinates?.y;
    let best: { id: string; d: number } | null = null;
    for (const d of args.droppableContainers) {
      const r = args.droppableRects.get(d.id);
      if (!inCar.has(String(d.id)) || !r || y == null) continue;
      const dist = Math.abs(y - (r.top + r.height / 2));
      if (!best || dist < best.d) best = { id: String(d.id), d: dist };
    }
    return best ? [{ id: best.id }] : [car];
  };

  /** Own cars before the concert: nothing goes in or out by dragging. */
  const locked = new Set(board.cars.filter((c) => c.locked).map((c) => c.eventCarId));

  function onDragStart(e: DragStartEvent) {
    const id = String(e.active.id);
    const start = id.startsWith("person:") ? Object.fromEntries(board.cars.map((c) => [c.eventCarId, peopleOf(c)])) : null;
    snapshot.current = start ?? {};
    lists.current = start;
    // From the pool a person starts over no car yet.
    setDrag({ id, lists: start, illegal: Boolean(start) && !Object.values(start!).some((l) => l.includes(id.slice(7))) });
  }

  function onDragOver(e: DragOverEvent) {
    const [kind, id] = String(e.active.id).split(":");
    if (kind !== "person") {
      setDrag((d) => d && { ...d, illegal: !e.over });
      return;
    }
    // Nowhere to put them: show everything as it was.
    if (!e.over || !lists.current) return setLists(snapshot.current, true);
    const [overKind, overId] = String(e.over.id).split(":");
    const to = overKind === "car" ? overId : carOf(overId);
    if (!to || locked.has(to)) return setLists(snapshot.current, true);
    const from = carOf(id);
    if (from === to) return setDrag((d) => d && { ...d, illegal: false });
    // Into another car's list, before or after the card it is over.
    const next = Object.fromEntries(Object.entries(lists.current).map(([k, v]) => [k, v.filter((x) => x !== id)]));
    const list = next[to];
    let at = list.length;
    if (overKind === "person") {
      const r = e.active.rect.current.translated;
      const below = r ? r.top + r.height / 2 > e.over.rect.top + e.over.rect.height / 2 : false;
      at = list.indexOf(overId) + (below ? 1 : 0);
    }
    list.splice(at, 0, id);
    setLists(next, false);
  }

  function onDragEnd(e: DragEndEvent) {
    const [kind, id] = String(e.active.id).split(":");
    const current = lists.current;
    lists.current = null;
    setDrag(null);
    if (!e.over) return;
    const [dropKind, dropId] = String(e.over.id).split(":");
    if (kind === "person") {
      if (!current) return;
      const to = dropKind === "car" ? dropId : Object.keys(current).find((k) => current[k].includes(dropId));
      if (!to || locked.has(to)) return;
      let order = current[to];
      // Within one list the sortable shows the new place; make it so.
      if (dropKind === "person" && order.includes(id)) order = arrayMove(order, order.indexOf(id), order.indexOf(dropId));
      // Same people in the same order: nothing to save or recompute.
      if (order.join() === (snapshot.current[to] ?? []).join()) return;
      run({ op: "arrangeCar", stepId: board.stepId, eventCarId: to, personIds: order.join(",") });
      return;
    }
    const to = dropKind === "pool" ? null : dropId;
    if (to && locked.has(to)) return;
    const move: Move = { kind: "bundle", bundleId: id, to };
    run({ op: "placeBundle", stepId: board.stepId, bundleId: id, eventCarId: to ?? "" }, move);
  }

  function onDragCancel() {
    lists.current = null;
    setDrag(null);
  }

  /** The card under the finger while dragging (drawn above everything, so nothing crops it). */
  function overlay() {
    if (!drag) return null;
    const [kind, id] = drag.id.split(":");
    const person = kind === "person" ? personOn(board, id) ?? candidates.find((c) => c.personId === id) : undefined;
    const bundle =
      kind === "bundle" ? [...board.poolBundles, ...board.cars.flatMap((c) => c.bundles)].find((b) => b.bundleId === id) : undefined;
    const name = person?.name ?? bundle?.name;
    if (!name) return null;
    return (
      <div className="relative h-full cursor-grabbing" data-testid="drag-overlay">
        <div
          className={cn(
            "flex h-full items-center gap-2 rounded-lg border bg-background px-2 py-1.5 text-sm shadow-lg transition-[opacity,filter]",
            bundle && "rounded-xl bg-card",
            drag.illegal && "border-dashed border-destructive/60 opacity-50 grayscale",
          )}
        >
          <GripVertical className="size-4 text-muted-foreground" />
          {person ? (
            <Avatar name={name} seed={id} pictureId={person.pictureId} color={person.color} size="card" />
          ) : (
            <GearPicture pictureId={bundle?.pictureId ?? null} name={name} kind={bundle?.container ? "container" : "item"} size={bundle?.size ?? null} className="size-12 rounded-md" />
          )}
          <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
        </div>
        {drag.illegal && (
          <span className="absolute top-full left-0 mt-1 rounded-md bg-destructive px-1.5 py-0.5 text-xs whitespace-nowrap text-white shadow" data-testid="drag-illegal">
            Ide nem teheted – elengedve visszakerül
          </span>
        )}
      </div>
    );
  }

  function run(fields: Record<string, string>, base: Move | null = moveOf(fields)) {
    // Someone not on the event yet: give the optimistic move the whole person (they are not in
    // the pool), so the picture and colour are right at once.
    const named = (m: Move): Move => {
      if (m.kind === "many") return { ...m, moves: m.moves.map(named) };
      const candidate = m.kind === "person" ? candidates.find((x) => x.personId === m.personId) : undefined;
      return m.kind === "person" && candidate ? { ...m, who: candidate } : m;
    };
    let move: Move | null = base && named(base);
    if (move?.kind === "arrange") {
      const m = move;
      move = { ...m, people: Object.fromEntries(candidates.filter((c) => m.personIds.includes(c.personId)).map((c) => [c.personId, c])) };
    }
    startTransition(async () => {
      if (move) addMove(move);
      // One change at a time on the whole page: each waits for the one before it.
      const res = await enqueue(() => boardAction(fd(fields)));
      setError(res.error ?? null);
    });
  }

  // People being dragged into a car for now are shown there, not here.
  const dragged = new Set(Object.values(drag?.lists ?? {}).flat());
  // Going their own way here: a box per way next to the cars; the rest isn't set up yet.
  const pool = board.poolPeople.filter((p) => !dragged.has(p.personId));
  const unset = pool.filter((p) => !p.own);
  const done = !board.poolPeople.filter((p) => !p.own).length && !board.poolBundles.length;
  return (
    <CandidatesContext.Provider value={candidates}>
    <GearMenuContext.Provider value={openGearMenu}>
    <GoogleContext.Provider value={googleEnabled}>
    <RunContext.Provider value={run}>
    <DragContext.Provider value={{ lists: drag?.lists ?? null, illegal: drag?.illegal ?? false }}>
    <DndContext
      id={`board-${board.stepId}`}
      sensors={sensors}
      collisionDetection={collide}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={onDragCancel}
    >
      <div ref={root} className="flex flex-col gap-2" data-testid="move-board" data-move={board.moveType} data-step-id={board.stepId}>
      {board.sourceLabel && <MirrorSwitch board={board} own={own} />}
      {!board.empty && (
        <OpForm fields={{ op: "clearMove", stepId: board.stepId }} className="self-start">
          <Button type="submit" variant="outline" size="sm" data-testid="clear-move">Újrakezdés üresen</Button>
        </OpForm>
      )}
      <p className={cn("h-4 text-xs text-muted-foreground transition-opacity", pending ? "opacity-100" : "opacity-0")} aria-live="polite">
        {pending ? "Mentés, menetidők számolása…" : ""}
      </p>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
        {board.cars.map((c) => (
          <CarCard key={c.eventCarId} car={c} board={board} />
        ))}
        {/* People getting there another way are set too: one box per way, next to the cars. */}
        {modes
            .filter((m) => pool.some((p) => p.own && p.mode === m))
            .map((m) => {
              const Icon = modeIcon[m];
              return (
                <div key={m} className="flex flex-col gap-2 rounded-xl border border-t-4 border-t-sky-500 bg-card p-3" data-mode={m} data-testid="own-way">
                  <div className="flex items-center gap-2 font-medium">
                    <span className="flex size-9 items-center justify-center rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    {travelModeLabel[m]}
                    <span className="text-xs font-normal text-muted-foreground">· saját úton</span>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {pool
                      .filter((p) => p.own && p.mode === m)
                      .map((p) => (
                        <Chip key={p.personId} id={`person:${p.personId}`}>
                          <PersonSetup board={board} person={p} />
                        </Chip>
                      ))}
                  </div>
                </div>
              );
            })}
      </div>

      <Drop id="pool:" className="rounded-xl border border-dashed p-3">
        {/* Done when every person and every needed piece of gear has a place (cars or own way). */}
        {done ? (
          <div className="flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400" data-testid="pool-done">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden /> Mindenki beosztva
          </div>
        ) : (
          <div className="mb-2 flex items-center gap-1.5 text-sm font-medium text-amber-800 dark:text-amber-400" data-testid="pool-open">
            <AlertTriangle className="size-4 shrink-0" aria-hidden /> {POOL_TITLE[board.moveType]}
          </div>
        )}
        {/* People not set up yet: hold a card to put them in a car or choose how they come. */}
        {unset.length > 0 && (
          <div className="mb-2 flex flex-col gap-1.5" data-testid="not-set">
            {unset.map((p) => (
              <Chip key={p.personId} id={`person:${p.personId}`}>
                <PersonSetup board={board} person={p} />
              </Chip>
            ))}
          </div>
        )}
        {/* Same cards as in the cars: full width, one per line. */}
        <div className="flex flex-col gap-1.5" data-testid="pool-list">
          {board.poolBundles.map((b) => (
            <Chip key={b.bundleId} id={`bundle:${b.bundleId}`} className={GEAR_CARD}>
              <GearHold b={b} from={null} sub={b.where} />
            </Chip>
          ))}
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
      <DragOverlay dropAnimation={null}>{overlay()}</DragOverlay>
      <DialogFrame dialog={gearDialog} title={gearFor ? `${gearFor.b.name}: melyik autóba?` : "Melyik autóba?"} testId="gear-car-sheet">
        {gearFor && (
          <GearCarChoice
            board={board}
            from={gearFor.from}
            onPick={(to) => {
              const { b } = gearFor;
              gearDialog.close();
              if (to !== gearFor.from) run({ op: "placeBundle", stepId: board.stepId, bundleId: b.bundleId, eventCarId: to ?? "" }, { kind: "bundle", bundleId: b.bundleId, to });
            }}
          />
        )}
      </DialogFrame>
    </DndContext>
    </DragContext.Provider>
    </RunContext.Provider>
    </GoogleContext.Provider>
    </GearMenuContext.Provider>
    </CandidatesContext.Provider>
  );
}
