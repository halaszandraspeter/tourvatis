import { PageHeader } from "@/components/page-header";
import { PersonForm } from "../person-form";

export default function NewPersonPage() {
  return (
    <div className="max-w-xl">
      <PageHeader title="Új személy" back="/emberek" />
      <PersonForm />
    </div>
  );
}
