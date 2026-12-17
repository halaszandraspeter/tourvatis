import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { carColors } from "./colors";

/** Colour of every car (once per request): its owner's colour, chosen or automatic. */
export const loadCarColors = cache(async () =>
  carColors(
    await db
      .select({ id: schema.car.id, ownerId: schema.car.ownerId, color: schema.person.color })
      .from(schema.car)
      .innerJoin(schema.person, eq(schema.car.ownerId, schema.person.id)),
  ),
);
