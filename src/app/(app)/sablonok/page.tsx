import Link from "next/link";
import { asc, count, eq } from "drizzle-orm";
import { Clock, Package, Plus } from "lucide-react";
import { db, schema } from "@/db";
import { EmptyState, ListRow, PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { endModeLabel } from "@/lib/labels";

export default async function TemplatesPage() {
  const [rows, gearRows] = await Promise.all([
    db
      .select({ t: schema.template, steps: count(schema.templateStep.id) })
      .from(schema.template)
      .leftJoin(schema.templateStep, eq(schema.templateStep.templateId, schema.template.id))
      .groupBy(schema.template.id)
      .orderBy(asc(schema.template.name)),
    db
      .select({ t: schema.gearTemplate, bundles: count(schema.gearTemplateBundle.id) })
      .from(schema.gearTemplate)
      .leftJoin(schema.gearTemplateBundle, eq(schema.gearTemplateBundle.templateId, schema.gearTemplate.id))
      .groupBy(schema.gearTemplate.id)
      .orderBy(asc(schema.gearTemplate.name)),
  ]);

  return (
    <>
      <PageHeader title="Sablonok" />
      <section className="mb-8">
        <div className="mb-2 flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-md bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300">
            <Clock className="size-4" />
          </span>
          <h2 className="font-semibold">Menetrend sablonok</h2>
          <Link href="/sablonok/uj" className={buttonVariants({ size: "sm", variant: "outline", className: "ml-auto" })}>
            <Plus /> Új menetrend
          </Link>
        </div>
        {rows.length === 0 ? (
          <EmptyState>Még nincs menetrend sablon. Az „Új menetrend” egy szokásos koncertnappal tölti ki, azt igazítsd a saját rutinotokhoz.</EmptyState>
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
      </section>
      <section>
        <div className="mb-2 flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
            <Package className="size-4" />
          </span>
          <h2 className="font-semibold">Cucc sablonok</h2>
          <Link href="/sablonok/cucc/uj" className={buttonVariants({ size: "sm", variant: "outline", className: "ml-auto" })}>
            <Plus /> Új cucc sablon
          </Link>
        </div>
        {gearRows.length === 0 ? (
          <EmptyState>Még nincs cucc sablon. Egy sablon azt sorolja fel, milyen cuccok kellenek egy fajta koncerthez (pl. teljes zenekar, akusztik).</EmptyState>
        ) : (
          <div className="flex flex-col gap-2">
            {gearRows.map(({ t, bundles }) => (
              <ListRow key={t.id} href={`/sablonok/cucc/${t.id}`} title={t.name} meta={`${bundles} cucc`} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}
