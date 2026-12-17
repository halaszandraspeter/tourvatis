import {
  boolean,
  uniqueIndex,
  doublePrecision,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

export const personRole = pgEnum("person_role", ["member", "crew"]);
export const travelMode = pgEnum("travel_mode", ["DRIVE", "TRANSIT", "BICYCLE", "WALK", "TWO_WHEELER"]);
export const bundleHome = pgEnum("bundle_home", ["practice_room", "person_home"]);
/**
 * move = people and/or gear travel from one place to another (with a per-car manifest),
 * pack = gear into / out of the cars (named by where it sits: before a move "Bepakolás", after "Kipakolás").
 */
export const stepKind = pgEnum("step_kind", ["move", "pack", "soundcheck", "show", "custom"]);
/** Ends of a move. homes = everyone's own place (gathering / going home). */
export const movePlace = pgEnum("move_place", ["homes", "practice_room", "venue", "custom"]);
/** What a move carries. */
export const moveCargo = pgEnum("move_cargo", ["people", "gear", "both"]);
export const endMode = pgEnum("end_mode", ["return", "continue"]);
/** Where the day starts: the practice room, the previous event's venue (chained gigs) or a custom address (hotel). */
export const startMode = pgEnum("start_mode", ["practice_room", "previous_event", "custom"]);
/**
 * Where a passenger gets in / out on a move between two fixed places:
 * none = at the start / end of the move, enroute = at their home on the way.
 * In moves from / to homes every seat is a pickup / drop-off at home ("home").
 */
export const seatStop = pgEnum("seat_stop", ["none", "home", "enroute"]);
export const locationType = pgEnum("location_type", ["practice_room", "car", "person_home"]);
export const moveSource = pgEnum("move_source", ["event", "manual"]);
/** How much room a bundle takes: a seat holds 1 large, 2 medium or 4 small. */
export const bundleSize = pgEnum("bundle_size", ["small", "medium", "large", "xlarge"]);
/** item: one thing (a guitar, a cable box); container: a case or bag that holds items. */
export const gearKind = pgEnum("gear_kind", ["item", "container"]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** Address fields shared by people, venues and settings. lat/lng are null until geocoded. */
const address = (prefix: string) => ({
  address: text(`${prefix}address`),
  lat: doublePrecision(`${prefix}lat`),
  lng: doublePrecision(`${prefix}lng`),
});

/**
 * Small profile pictures (resized in the browser to ~320px WebP), stored in the database so no
 * extra storage service is needed. A changed picture gets a new row, so URLs can be cached forever.
 */
export const picture = pgTable("picture", {
  id: uuid().primaryKey().defaultRandom(),
  mime: text().notNull(),
  /** base64 */
  data: text().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

const pictureId = () => uuid("picture_id").references((): AnyPgColumn => picture.id, { onDelete: "set null" });

export const person = pgTable("person", {
  id: uuid().primaryKey().defaultRandom(),
  pictureId: pictureId(),
  name: text().notNull(),
  role: personRole().notNull().default("member"),
  phone: text(),
  ...address("home_"),
  travelMode: travelMode("travel_mode").notNull().default("DRIVE"),
  /**
   * Added to new events by default. Members always are (someone who leaves is deleted); for crew /
   * guests it's a choice.
   */
  comesByDefault: boolean("comes_by_default").notNull().default(true),
  /** Palette key for telling people (and their cars) apart on screen; null = automatic. */
  color: text(),
  ...timestamps,
});

export const car = pgTable("car", {
  id: uuid().primaryKey().defaultRandom(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => person.id, { onDelete: "restrict" }),
  plate: text().notNull(),
  model: text(),
  seats: integer().notNull().default(5),
  /** Room in the boot, counted in seats (people can't sit there); halves allowed, e.g. 2.5. */
  trunkSlots: doublePrecision("trunk_slots").notNull().default(2),
  pictureId: pictureId(),
  notes: text(),
  ...timestamps,
});

export const bundle = pgTable("bundle", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  kind: gearKind().notNull().default("item"),
  home: bundleHome().notNull().default("practice_room"),
  /** Set when home = person_home. */
  homePersonId: uuid("home_person_id").references(() => person.id, { onDelete: "set null" }),
  /** Whose it is; null = közös (the band's). */
  ownerId: uuid("owner_id").references(() => person.id, { onDelete: "set null" }),
  size: bundleSize(),
  pictureId: pictureId(),
  notes: text(),
  ...timestamps,
});

/**
 * What a container holds. An item may sit in more than one container (e.g. a spare cable in two
 * cases); gear templates warn when that makes something appear twice.
 */
export const bundleContent = pgTable(
  "bundle_content",
  {
    id: uuid().primaryKey().defaultRandom(),
    containerId: uuid("container_id")
      .notNull()
      .references(() => bundle.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => bundle.id, { onDelete: "cascade" }),
    sort: integer().notNull().default(0),
  },
  (t) => [uniqueIndex("bundle_content_idx").on(t.containerId, t.itemId)],
);

export const venue = pgTable("venue", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  ...address(""),
  parkingNotes: text("parking_notes"),
  contactName: text("contact_name"),
  contactPhone: text("contact_phone"),
  notes: text(),
  ...timestamps,
});

/** Single-row table (id = 1). */
export const settings = pgTable("settings", {
  id: integer().primaryKey().default(1),
  practiceRoomAddress: text("practice_room_address"),
  practiceRoomLat: doublePrecision("practice_room_lat"),
  practiceRoomLng: doublePrecision("practice_room_lng"),
  /** Minutes to arrive before the meet time. */
  arrivalBufferMin: integer("arrival_buffer_min").notNull().default(10),
  /** Default buffer added to computed drive times. */
  driveBufferMin: integer("drive_buffer_min").notNull().default(15),
  /** Length of the gathering at the practice room (minutes) on every event. */
  gatherMin: integer("gather_min").notNull().default(10),
  ...timestamps,
});

/** Where a move goes and what it carries (null for other step kinds). */
function moveFields() {
  return {
    moveFrom: movePlace("move_from"),
    moveTo: movePlace("move_to"),
    cargo: moveCargo(),
  };
}

export const template = pgTable("template", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  endMode: endMode("end_mode").notNull().default("return"),
  ...timestamps,
});

export const templateStep = pgTable("template_step", {
  id: uuid().primaryKey().defaultRandom(),
  templateId: uuid("template_id")
    .notNull()
    .references(() => template.id, { onDelete: "cascade" }),
  kind: stepKind().notNull(),
  label: text().notNull(),
  /** For moves between fixed places: fallback estimate until computed from the Routes API. */
  durationMin: integer("duration_min").notNull().default(0),
  ...moveFields(),
  sort: integer().notNull().default(0),
});

/** A named set of bundles a kind of gig needs (e.g. "Full band", "Akusztik"). */
export const gearTemplate = pgTable("gear_template", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  ...timestamps,
});

export const gearTemplateBundle = pgTable(
  "gear_template_bundle",
  {
    id: uuid().primaryKey().defaultRandom(),
    templateId: uuid("template_id")
      .notNull()
      .references(() => gearTemplate.id, { onDelete: "cascade" }),
    bundleId: uuid("bundle_id")
      .notNull()
      .references(() => bundle.id, { onDelete: "cascade" }),
  },
  (t) => [uniqueIndex("gear_template_bundle_idx").on(t.templateId, t.bundleId)],
);

export const event = pgTable("event", {
  id: uuid().primaryKey().defaultRandom(),
  title: text().notNull(),
  venueId: uuid("venue_id").references(() => venue.id, { onDelete: "set null" }),
  templateId: uuid("template_id").references(() => template.id, { onDelete: "set null" }),
  /** The anchor of the whole timeline. */
  showStart: timestamp("show_start", { withTimezone: true }).notNull(),
  endMode: endMode("end_mode").notNull().default("return"),
  startMode: startMode("start_mode").notNull().default("practice_room"),
  /** Chained gigs: the event this one continues from. */
  previousEventId: uuid("previous_event_id").references((): AnyPgColumn => event.id, { onDelete: "set null" }),
  /** startMode = custom: e.g. the hotel. */
  startAddress: text("start_address"),
  startLat: doublePrecision("start_lat"),
  startLng: doublePrecision("start_lng"),
  /** Where the cars park at the venue (Google address) and how to get in. Notes fall back to the venue's. */
  parkingAddress: text("parking_address"),
  parkingLat: doublePrecision("parking_lat"),
  parkingLng: doublePrecision("parking_lng"),
  parkingNotes: text("parking_notes"),
  /** Optional packing at the practice room on an earlier day. */
  preloadStart: timestamp("preload_start", { withTimezone: true }),
  preloadDurationMin: integer("preload_duration_min"),
  routesComputedAt: timestamp("routes_computed_at", { withTimezone: true }),
  /** Why something could not be computed (missing coordinates, no route…). */
  routesNote: text("routes_note"),
  notes: text(),
  ...timestamps,
});

/** Who comes to an event and how they get to the start point. */
export const eventPerson = pgTable(
  "event_person",
  {
    id: uuid().primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => event.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    attending: boolean().notNull().default(true),
    /**
     * Own way before the concert: the move on which they go alone from home to its destination
     * (the moves before it don't count on them). Null: with the team all the way.
     */
    thereStepId: uuid("there_step_id").references((): AnyPgColumn => eventStep.id, { onDelete: "set null" }),
    /** Own way after the concert: the move from whose start they go home alone (later moves don't count on them). */
    backStepId: uuid("back_step_id").references((): AnyPgColumn => eventStep.id, { onDelete: "set null" }),
    /** Overrides for this event; null = use the person's defaults. */
    travelMode: travelMode("travel_mode"),
    originAddress: text("origin_address"),
    originLat: doublePrecision("origin_lat"),
    originLng: doublePrecision("origin_lng"),
  },
  (t) => [uniqueIndex("event_person_event_person_idx").on(t.eventId, t.personId)],
);

/**
 * Times are not stored: they are computed from showStart + durations on read.
 * Only hand-edited ("pinned") times are persisted.
 */
export const eventStep = pgTable("event_step", {
  id: uuid().primaryKey().defaultRandom(),
  eventId: uuid("event_id")
    .notNull()
    .references(() => event.id, { onDelete: "cascade" }),
  kind: stepKind().notNull(),
  label: text().notNull(),
  durationMin: integer("duration_min").notNull().default(0),
  pinnedAt: timestamp("pinned_at", { withTimezone: true }),
  skipped: boolean().notNull().default(false),
  ...moveFields(),
  /** Moves to / from a custom place (e.g. the hotel). */
  placeAddress: text("place_address"),
  placeLat: doublePrecision("place_lat"),
  placeLng: doublePrecision("place_lng"),
  /** Moves between fixed places: computed drive minutes (longest car route, without buffer). */
  computedMin: integer("computed_min"),
  /**
   * false: the manifest is a copy of an earlier move (the opposite one reversed, else the one
   * before) and is refreshed from it; true once someone opened / edited it.
   */
  manifestOwn: boolean("manifest_own").notNull().default(false),
  sort: integer().notNull().default(0),
});
/**
 * The gear an event needs. When an event has any, only these show up as "not yet packed";
 * when it has none, every bundle does (as before gear templates existed).
 */
export const eventNeed = pgTable(
  "event_need",
  {
    id: uuid().primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => event.id, { onDelete: "cascade" }),
    bundleId: uuid("bundle_id")
      .notNull()
      .references(() => bundle.id, { onDelete: "cascade" }),
  },
  (t) => [uniqueIndex("event_need_idx").on(t.eventId, t.bundleId)],
);

/**
 * Someone's things kept at home: brought to this event or left at home ("Otthonról hozzák").
 * Without a row: brought when the event needs it (or has no gear list).
 */
export const eventHomeGear = pgTable(
  "event_home_gear",
  {
    id: uuid().primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => event.id, { onDelete: "cascade" }),
    bundleId: uuid("bundle_id")
      .notNull()
      .references(() => bundle.id, { onDelete: "cascade" }),
    bring: boolean().notNull(),
  },
  (t) => [uniqueIndex("event_home_gear_idx").on(t.eventId, t.bundleId)],
);

/** A vehicle on one move of an event: a registered car, or (carId null) the driver's own unregistered car. */
export const eventCar = pgTable(
  "event_car",
  {
    id: uuid().primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => event.id, { onDelete: "cascade" }),
    stepId: uuid("step_id")
      .notNull()
      .references(() => eventStep.id, { onDelete: "cascade" }),
    carId: uuid("car_id").references(() => car.id, { onDelete: "cascade" }),
    driverId: uuid("driver_id").references(() => person.id, { onDelete: "set null" }),
    /**
     * The driver's own car on their own way (see event_person.there_step_id / back_step_id):
     * before the concert it carries only their own things; after it, whoever and whatever is put in.
     */
    ownWay: boolean("own_way").notNull().default(false),
    /** Computed minutes of this vehicle's route through its stops (start of the move → end). */
    routeMin: integer("route_min"),
    routeNote: text("route_note"),
    sort: integer().notNull().default(0),
  },
  (t) => [uniqueIndex("event_car_step_car_idx").on(t.stepId, t.carId)],
);

export const eventSeat = pgTable(
  "event_seat",
  {
    id: uuid().primaryKey().defaultRandom(),
    eventCarId: uuid("event_car_id")
      .notNull()
      .references(() => eventCar.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    stop: seatStop().notNull().default("none"),
    /** Picked up / dropped here instead of at home (an address chosen from Google's suggestions). */
    stopAddress: text("stop_address"),
    stopLat: doublePrecision("stop_lat"),
    stopLng: doublePrecision("stop_lng"),
    sort: integer().notNull().default(0),
    /** Minutes from the start of its route segment to this stop (computed). */
    offsetMin: integer("offset_min"),
  },
  (t) => [uniqueIndex("event_seat_car_person_idx").on(t.eventCarId, t.personId)],
);

export const eventBundle = pgTable(
  "event_bundle",
  {
    id: uuid().primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => event.id, { onDelete: "cascade" }),
    stepId: uuid("step_id")
      .notNull()
      .references(() => eventStep.id, { onDelete: "cascade" }),
    bundleId: uuid("bundle_id")
      .notNull()
      .references(() => bundle.id, { onDelete: "cascade" }),
    eventCarId: uuid("event_car_id")
      .notNull()
      .references(() => eventCar.id, { onDelete: "cascade" }),
  },
  (t) => [uniqueIndex("event_bundle_step_bundle_idx").on(t.stepId, t.bundleId)],
);

/** Computed own travel of a person on a move (when they are not in a car of it). */
export const personMove = pgTable(
  "person_move",
  {
    id: uuid().primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => event.id, { onDelete: "cascade" }),
    stepId: uuid("step_id")
      .notNull()
      .references(() => eventStep.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    travelMin: integer("travel_min"),
    travelNote: text("travel_note"),
  },
  (t) => [uniqueIndex("person_move_step_person_idx").on(t.stepId, t.personId)],
);

/**
 * "From `at` on, the bundle is at …". Current location = latest move with at <= now.
 * Event moves are regenerated whenever the event changes; manual moves are kept.
 */
export const bundleMove = pgTable("bundle_move", {
  id: uuid().primaryKey().defaultRandom(),
  bundleId: uuid("bundle_id")
    .notNull()
    .references(() => bundle.id, { onDelete: "cascade" }),
  at: timestamp({ withTimezone: true }).notNull(),
  toType: locationType("to_type").notNull(),
  toCarId: uuid("to_car_id").references(() => car.id, { onDelete: "set null" }),
  toPersonId: uuid("to_person_id").references(() => person.id, { onDelete: "set null" }),
  source: moveSource().notNull(),
  eventId: uuid("event_id").references(() => event.id, { onDelete: "cascade" }),
  /** e.g. "Bepakolás", "Bontás", "Kipakolás" for event moves. */
  note: text(),
  byPersonId: uuid("by_person_id").references(() => person.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Cache of Routes API answers. */
export const routeCache = pgTable("route_cache", {
  key: text().primaryKey(),
  durationSec: integer("duration_sec"),
  /** JSON: { legsSec: number[], order: number[] | null } */
  extra: text(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Google Weather answers per (rounded) location, kept briefly to save API calls. */
export const weatherCache = pgTable("weather_cache", {
  key: text().primaryKey(),
  /** JSON: WeatherSlot[] */
  data: text().notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});

export const changeLog = pgTable("change_log", {
  id: uuid().primaryKey().defaultRandom(),
  at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  actorId: uuid("actor_id").references(() => person.id, { onDelete: "set null" }),
  entity: text().notNull(),
  entityId: text("entity_id"),
  summary: text().notNull(),
});

export type Person = typeof person.$inferSelect;
export type Car = typeof car.$inferSelect;
export type Bundle = typeof bundle.$inferSelect;
export type Venue = typeof venue.$inferSelect;
export type Settings = typeof settings.$inferSelect;
export type Template = typeof template.$inferSelect;
export type TemplateStep = typeof templateStep.$inferSelect;
export type Event = typeof event.$inferSelect;
export type EventStep = typeof eventStep.$inferSelect;
export type EventPerson = typeof eventPerson.$inferSelect;
export type EventCar = typeof eventCar.$inferSelect;
export type EventSeat = typeof eventSeat.$inferSelect;
export type MovePlace = (typeof movePlace.enumValues)[number];
export type MoveCargo = (typeof moveCargo.enumValues)[number];
export type BundleMove = typeof bundleMove.$inferSelect;
export type SeatStop = (typeof seatStop.enumValues)[number];
export type StepKind = (typeof stepKind.enumValues)[number];
export type EndMode = (typeof endMode.enumValues)[number];
export type BundleSize = (typeof bundleSize.enumValues)[number];
export type GearKind = (typeof gearKind.enumValues)[number];
export type GearTemplate = typeof gearTemplate.$inferSelect;
export type StartMode = (typeof startMode.enumValues)[number];
