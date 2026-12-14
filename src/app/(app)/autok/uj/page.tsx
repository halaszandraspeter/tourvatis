import { PageHeader } from "@/components/page-header";
import { getMe } from "@/lib/session";
import { CarForm } from "../car-form";

export default async function NewCarPage() {
  const me = await getMe();
  return (
    <div className="max-w-xl">
      <PageHeader title="Új autó" back="/autok" />
      <CarForm defaultOwnerId={me?.role === "member" ? me.id : undefined} />
    </div>
  );
}
