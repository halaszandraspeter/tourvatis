import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { EmptyState, PageHeader } from "@/components/page-header";
import { formatDateTime } from "@/lib/time";

export default async function ChangeLogPage() {
  const rows = await db
    .select({ log: schema.changeLog, actor: schema.person.name })
    .from(schema.changeLog)
    .leftJoin(schema.person, eq(schema.changeLog.actorId, schema.person.id))
    .orderBy(desc(schema.changeLog.at))
    .limit(200);

  return (
    <>
      <PageHeader title="Napló" />
      {rows.length === 0 ? (
        <EmptyState>Még nincs változás.</EmptyState>
      ) : (
        <ol className="flex flex-col divide-y rounded-xl border">
          {rows.map(({ log, actor }) => (
            <li key={log.id} className="flex flex-col gap-0.5 px-4 py-2.5 text-sm sm:flex-row sm:gap-4">
              <time className="shrink-0 text-muted-foreground tabular-nums">{formatDateTime(log.at)}</time>
              <span className="shrink-0 font-medium">{actor ?? "?"}</span>
              <span>{log.summary}</span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
