import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { carColors } from "./colors";

/** Colour of every car (once per request): its owner's colour, or an automatic one. */
export const loadCarColors = cache(async () =>
  carColors(
    await db
      .select({ id: schema.car.id, color: schema.person.color, createdAt: schema.car.createdAt })
      .from(schema.car)
      .innerJoin(schema.person, eq(schema.car.ownerId, schema.person.id)),
  ),
);
