import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { DeleteForm } from "@/components/form";
import { PageHeader } from "@/components/page-header";
import { Separator } from "@/components/ui/separator";
import { isUuid } from "@/lib/form-data";
import { deleteBundle } from "../actions";
import { BundleForm } from "../bundle-form";

export default async function EditBundlePage({ params }: PageProps<"/cuccok/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [[bundle], items] = await Promise.all([
    db.select().from(schema.bundle).where(eq(schema.bundle.id, id)),
    db.select().from(schema.bundleItem).where(eq(schema.bundleItem.bundleId, id)).orderBy(asc(schema.bundleItem.sort)),
  ]);
  if (!bundle) notFound();
  return (
    <div className="max-w-xl">
      <PageHeader title={bundle.name} back="/cuccok" />
      <BundleForm bundle={bundle} items={items} />
      <Separator className="my-6" />
      <DeleteForm action={deleteBundle} id={bundle.id} confirmText={`Biztosan törlöd: ${bundle.name}?`} />
    </div>
  );
}
