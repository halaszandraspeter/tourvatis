import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import { count, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { PageHeader } from "@/components/page-header";
import { getSettings } from "@/lib/settings";
import { requireMe } from "@/lib/session";

export default async function MyDayPage() {
  const me = await requireMe();
  const [settings, [people], [homes], [cars], [bundles], [venues]] = await Promise.all([
    getSettings(),
    db.select({ n: count() }).from(schema.person),
    db.select({ n: count() }).from(schema.person).where(isNotNull(schema.person.lat)),
    db.select({ n: count() }).from(schema.car),
    db.select({ n: count() }).from(schema.bundle),
    db.select({ n: count() }).from(schema.venue),
  ]);

  const steps = [
    { done: settings.practiceRoomLat != null, href: "/beallitasok", label: "Próbaterem címe (koordinátával)" },
    { done: people.n > 1, href: "/emberek", label: `Tagok és stáb felvétele (${people.n})` },
    { done: homes.n > 0, href: "/emberek", label: `Lakcímek (${homes.n}/${people.n})` },
    { done: cars.n > 0, href: "/autok", label: `Autók rendszámmal (${cars.n})` },
    { done: bundles.n > 0, href: "/cuccok", label: `Cuccok csoportosítva (${bundles.n})` },
    { done: venues.n > 0, href: "/helyszinek", label: `Helyszínek (${venues.n})` },
  ];

  return (
    <>
      <PageHeader title={`Szia, ${me.name}!`} />
      <section className="rounded-xl border p-4">
        <h2 className="mb-1 font-semibold">Alapadatok</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          Itt lesz a következő koncerted: mikor indulj, melyik autó, ki vezet, mit viszel. Előbb töltsük fel az alapokat:
        </p>
        <ul className="flex flex-col gap-1">
          {steps.map((s) => (
            <li key={s.label}>
              <Link href={s.href} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-muted">
                {s.done ? <CheckCircle2 className="size-4 text-emerald-600" /> : <Circle className="size-4 text-muted-foreground" />}
                <span className={s.done ? "text-muted-foreground" : ""}>{s.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
