import { PageHeader } from "@/components/page-header";
import { BundleForm } from "../bundle-form";

export default async function NewBundlePage({ searchParams }: PageProps<"/cuccok/uj">) {
  const { tipus } = await searchParams;
  const kind = tipus === "container" ? "container" : "item";
  return (
    <div className="max-w-xl">
      <PageHeader title={kind === "container" ? "Új csomag" : "Új tárgy"} back="/cuccok" />
      <BundleForm kind={kind} />
    </div>
  );
}
