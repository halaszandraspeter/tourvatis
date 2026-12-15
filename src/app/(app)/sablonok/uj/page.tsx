import { PageHeader } from "@/components/page-header";
import { DEFAULT_TEMPLATE_STEPS } from "@/lib/labels";
import { getSettings } from "@/lib/settings";
import { TemplateForm } from "../template-form";

export default async function NewTemplatePage() {
  const settings = await getSettings();
  return (
    <div className="max-w-2xl">
      <PageHeader title="Új sablon" back="/sablonok" />
      <TemplateForm steps={DEFAULT_TEMPLATE_STEPS} gatherMin={settings.gatherMin} />
    </div>
  );
}
