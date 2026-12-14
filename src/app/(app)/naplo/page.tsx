import { Fragment } from "react";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { EmptyState, PageHeader } from "@/components/page-header";
import { LOG_GROUPS, loadLog, logHref, type LogGroup } from "@/lib/changelog";
import { isUuid } from "@/lib/form-data";
import { formatDayLong, formatTime, sameLocalDay } from "@/lib/time";
import { cn } from "@/lib/utils";

export default async function ChangeLogPage({ searchParams }: PageProps<"/naplo">) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const group = one(sp.mi) as LogGroup | undefined;
  const validGroup = group && group in LOG_GROUPS ? group : undefined;
  const ki = one(sp.ki);
  const actorId = ki && isUuid(ki) ? ki : undefined;
  const elotte = one(sp.elotte);
  const before = elotte && !Number.isNaN(Date.parse(elotte)) ? new Date(elotte) : undefined;

  const [{ rows, more, alive }, members] = await Promise.all([
    loadLog({ group: validGroup, actorId, before }),
    db
      .select({ id: schema.person.id, name: schema.person.name })
      .from(schema.person)
      .where(eq(schema.person.role, "member"))
      .orderBy(asc(schema.person.name)),
  ]);

  const href = (p: { mi?: string; ki?: string; elotte?: string }) => {
    const q = new URLSearchParams();
    const mi = "mi" in p ? p.mi : validGroup;
    const k = "ki" in p ? p.ki : actorId;
    if (mi) q.set("mi", mi);
    if (k) q.set("ki", k);
    if (p.elotte) q.set("elotte", p.elotte);
    const s = q.toString();
    return s ? `/naplo?${s}` : "/naplo";
  };
  const chip = (active: boolean) =>
    cn("rounded-full border px-3 py-1 text-sm", active ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted");

  return (
    <>
      <PageHeader title="Napló" />
      <nav className="mb-2 flex flex-wrap gap-1.5" aria-label="Szűrés téma szerint">
        <Link href={href({ mi: undefined })} className={chip(!validGroup)}>Mind</Link>
        {(Object.keys(LOG_GROUPS) as LogGroup[]).map((g) => (
          <Link key={g} href={href({ mi: g })} className={chip(validGroup === g)}>{LOG_GROUPS[g].label}</Link>
        ))}
      </nav>
      <nav className="mb-4 flex flex-wrap gap-1.5" aria-label="Szűrés személy szerint">
        <Link href={href({ ki: undefined })} className={chip(!actorId)}>Bárki</Link>
        {members.map((m) => (
          <Link key={m.id} href={href({ ki: m.id })} className={chip(actorId === m.id)}>{m.name}</Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyState>Nincs ilyen változás.</EmptyState>
      ) : (
        <ol className="flex flex-col rounded-xl border">
          {rows.map(({ log, actor }, i) => {
            const newDay = i === 0 || !sameLocalDay(rows[i - 1].log.at, log.at);
            const link = logHref(log.entity, log.entityId, alive);
            return (
              <Fragment key={log.id}>
                {newDay && (
                  <li className={cn("bg-muted/40 px-4 py-1.5 text-xs font-medium text-muted-foreground capitalize", i > 0 && "border-t")}>
                    {formatDayLong(log.at)}
                  </li>
                )}
                <li className="flex flex-col gap-0.5 border-t px-4 py-2.5 text-sm sm:flex-row sm:gap-4">
                  <time className="shrink-0 text-muted-foreground tabular-nums">{formatTime(log.at)}</time>
                  <span className="shrink-0 font-medium">{actor ?? "?"}</span>
                  {link ? (
                    <Link href={link} className="underline-offset-2 hover:underline">{log.summary}</Link>
                  ) : (
                    <span>{log.summary}</span>
                  )}
                </li>
              </Fragment>
            );
          })}
        </ol>
      )}
      {more && (
        <div className="mt-3">
          <Link href={href({ elotte: rows.at(-1)!.log.at.toISOString() })} className="text-sm underline">Régebbiek</Link>
        </div>
      )}
    </>
  );
}
