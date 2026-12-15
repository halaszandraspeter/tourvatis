import "server-only";
import { cache } from "react";
import { db, schema } from "@/db";
import { carColors } from "./colors";

/** Colour of every car (once per request). */
export const loadCarColors = cache(async () =>
  carColors(await db.select({ id: schema.car.id, color: schema.car.color, createdAt: schema.car.createdAt }).from(schema.car)),
);
