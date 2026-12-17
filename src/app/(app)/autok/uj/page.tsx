import { PageHeader } from "@/components/page-header";
import { CarForm } from "../car-form";

export default function NewCarPage() {
  return (
    <div className="max-w-xl">
      <PageHeader title="Új autó" back="/autok" />
      <CarForm />
    </div>
  );
}
