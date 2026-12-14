import { asc, count, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { EmptyState, ListRow, PageHeader } from "@/components/page-header";
import { endModeLabel } from "@/lib/labels";

export default async function TemplatesPage() {
  const rows = await db
    .select({ t: schema.template, steps: count(schema.templateStep.id) })
    .from(schema.template)
    .leftJoin(schema.templateStep, eq(schema.templateStep.templateId, schema.template.id))
    .groupBy(schema.template.id)
    .orderBy(asc(schema.template.name));

  return (
    <>
      <PageHeader title="Sablonok" newHref="/sablonok/uj" />
      {rows.length === 0 ? (
        <EmptyState>Még nincs sablon. Az „Új” gomb egy szokásos koncertnappal tölti ki, azt igazítsd a saját rutinotokhoz.</EmptyState>
      ) : (
        <div className="flex flex-col gap-2">
          {rows.map(({ t, steps }) => (
            <ListRow
              key={t.id}
              href={`/sablonok/${t.id}`}
              title={t.name}
              meta={`${steps} lépés · ${t.endMode === "return" ? endModeLabel.return : "tovább a következő eseményre"}`}
            />
          ))}
        </div>
      )}
    </>
  );
}
