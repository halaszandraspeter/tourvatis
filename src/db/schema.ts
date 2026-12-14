import {
  boolean,
  doublePrecision,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const personRole = pgEnum("person_role", ["member", "crew"]);
export const travelMode = pgEnum("travel_mode", ["DRIVE", "TRANSIT", "BICYCLE", "WALK"]);
export const bundleHome = pgEnum("bundle_home", ["practice_room", "person_home"]);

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

export const person = pgTable("person", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  role: personRole().notNull().default("member"),
  phone: text(),
  ...address("home_"),
  travelMode: travelMode("travel_mode").notNull().default("DRIVE"),
  active: boolean().notNull().default(true),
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
  notes: text(),
  ...timestamps,
});

export const bundle = pgTable("bundle", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  home: bundleHome().notNull().default("practice_room"),
  /** Set when home = person_home. */
  homePersonId: uuid("home_person_id").references(() => person.id, { onDelete: "set null" }),
  notes: text(),
  ...timestamps,
});

export const bundleItem = pgTable("bundle_item", {
  id: uuid().primaryKey().defaultRandom(),
  bundleId: uuid("bundle_id")
    .notNull()
    .references(() => bundle.id, { onDelete: "cascade" }),
  name: text().notNull(),
  sort: integer().notNull().default(0),
});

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
  ...timestamps,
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
export type BundleItem = typeof bundleItem.$inferSelect;
export type Venue = typeof venue.$inferSelect;
export type Settings = typeof settings.$inferSelect;
