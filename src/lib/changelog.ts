import "server-only";
import { and, desc, eq, inArray, lt, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";

/** Filter groups on the Napló page. */
export const LOG_GROUPS = {
  esemenyek: { label: "Események", entities: ["event"] },
  cuccok: { label: "Cuccok", entities: ["bundle"] },
  emberek: { label: "Emberek, autók", entities: ["person", "car"] },
  egyeb: { label: "Helyszínek, sablonok, beállítások", entities: ["venue", "template", "gear_template", "settings"] },
} as const;
export type LogGroup = keyof typeof LOG_GROUPS;

const HREF: Record<string, string> = {
  event: "/esemenyek/",
  bundle: "/cuccok/",
  person: "/emberek/",
  car: "/autok/",
  venue: "/helyszinek/",
  template: "/sablonok/",
  gear_template: "/sablonok/cucc/",
};

/** Link to what a log entry is about (null for deleted things / settings). */
export function logHref(entity: string, entityId: string | null, alive: Set<string>) {
  if (entity === "settings") return "/beallitasok";
  if (!entityId || !HREF[entity] || !alive.has(entityId)) return null;
  return HREF[entity] + entityId;
}

export async function loadLog(opts: { group?: LogGroup; actorId?: string; entityId?: string; before?: Date; limit?: number }) {
  const where: SQL[] = [];
  if (opts.group) where.push(inArray(schema.changeLog.entity, [...LOG_GROUPS[opts.group].entities]));
  if (opts.actorId) where.push(eq(schema.changeLog.actorId, opts.actorId));
  if (opts.entityId) where.push(eq(schema.changeLog.entityId, opts.entityId));
  if (opts.before) where.push(lt(schema.changeLog.at, opts.before));
  const limit = opts.limit ?? 100;
  const rows = await db
    .select({ log: schema.changeLog, actor: schema.person.name })
    .from(schema.changeLog)
    .leftJoin(schema.person, eq(schema.changeLog.actorId, schema.person.id))
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(schema.changeLog.at))
    .limit(limit + 1);

  // Which referenced things still exist (to link only to live pages).
  const ids = (entity: string) => [...new Set(rows.filter((r) => r.log.entity === entity && r.log.entityId).map((r) => r.log.entityId!))];
  const tables = { event: schema.event, bundle: schema.bundle, person: schema.person, car: schema.car, venue: schema.venue, template: schema.template, gear_template: schema.gearTemplate };
  const alive = new Set<string>();
  await Promise.all(
    Object.entries(tables).map(async ([entity, table]) => {
      const list = ids(entity);
      if (!list.length) return;
      const found = await db.select({ id: table.id }).from(table).where(inArray(table.id, list));
      for (const f of found) alive.add(f.id);
    }),
  );
  return { rows: rows.slice(0, limit), more: rows.length > limit, alive };
}
