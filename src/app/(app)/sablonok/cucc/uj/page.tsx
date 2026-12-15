import { PageHeader } from "@/components/page-header";
import { GearTemplateForm } from "../gear-template-form";

export default function NewGearTemplatePage() {
  return (
    <div className="max-w-2xl">
      <PageHeader title="Új cucc sablon" back="/sablonok" />
      <GearTemplateForm />
    </div>
  );
}
