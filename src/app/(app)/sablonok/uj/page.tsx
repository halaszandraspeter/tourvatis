import { PageHeader } from "@/components/page-header";
import { DEFAULT_TEMPLATE_STEPS } from "@/lib/labels";
import { TemplateForm } from "../template-form";

export default function NewTemplatePage() {
  return (
    <div className="max-w-2xl">
      <PageHeader title="Új sablon" back="/sablonok" />
      <TemplateForm steps={DEFAULT_TEMPLATE_STEPS} />
    </div>
  );
}
