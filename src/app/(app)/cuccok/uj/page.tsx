import { PageHeader } from "@/components/page-header";
import { BundleForm } from "../bundle-form";

export default function NewBundlePage() {
  return (
    <div className="max-w-xl">
      <PageHeader title="Új cucc" back="/cuccok" />
      <BundleForm />
    </div>
  );
}
