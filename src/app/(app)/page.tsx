import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import { asc, count, gte, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { PageHeader } from "@/components/page-header";
import { getSettings } from "@/lib/settings";
import { requireMe } from "@/lib/session";
import { loadEvent, upcomingCutoff } from "@/lib/events";
import { formatDayLong, formatTime } from "@/lib/time";

export default async function MyDayPage() {
  const me = await requireMe();
  const [settings, [people], [homes], [cars], [bundles], [venues], [templates]] = await Promise.all([
    getSettings(),
    db.select({ n: count() }).from(schema.person),
    db.select({ n: count() }).from(schema.person).where(isNotNull(schema.person.lat)),
    db.select({ n: count() }).from(schema.car),
    db.select({ n: count() }).from(schema.bundle),
    db.select({ n: count() }).from(schema.venue),
    db.select({ n: count() }).from(schema.template),
  ]);
  const [next] = await db
    .select({ id: schema.event.id })
    .from(schema.event)
    .where(gte(schema.event.showStart, upcomingCutoff()))
    .orderBy(asc(schema.event.showStart))
    .limit(1);
  const nextEvent = next ? await loadEvent(next.id) : null;
  const mine = nextEvent?.attendees.find((a) => a.person.id === me.id);

  const steps = [
    { done: settings.practiceRoomLat != null, href: "/beallitasok", label: "Próbaterem címe (koordinátával)" },
    { done: people.n > 1, href: "/emberek", label: `Tagok és stáb felvétele (${people.n})` },
    { done: homes.n > 0, href: "/emberek", label: `Lakcímek (${homes.n}/${people.n})` },
    { done: cars.n > 0, href: "/autok", label: `Autók rendszámmal (${cars.n})` },
    { done: bundles.n > 0, href: "/cuccok", label: `Cuccok csoportosítva (${bundles.n})` },
    { done: venues.n > 0, href: "/helyszinek", label: `Helyszínek (${venues.n})` },
    { done: templates.n > 0, href: "/sablonok", label: `Koncertnap-sablon (${templates.n})` },
  ];

  const setupDone = steps.every((s) => s.done);

  return (
    <>
      <PageHeader title={`Szia, ${me.name}!`} />
      {nextEvent ? (
        <Link href={`/esemenyek/${nextEvent.event.id}`} className="mb-4 block rounded-xl border p-4 hover:bg-muted/40">
          <div className="text-xs font-medium text-muted-foreground uppercase">Következő</div>
          <div className="text-lg font-semibold">{nextEvent.event.title}</div>
          <div className="mb-3 text-sm text-muted-foreground capitalize">
            {formatDayLong(nextEvent.event.showStart)}
            {nextEvent.venue && ` · ${nextEvent.venue.name}`}
          </div>
          {mine && (
            <div className="mb-3 rounded-lg bg-primary/5 p-3">
              {!mine.ep.attending ? (
                <span className="text-sm">Erre nem jössz.</span>
              ) : mine.leaveAt ? (
                <>
                  <div className="text-2xl font-bold tabular-nums">
                    {mine.plan.kind === "pickup" ? `Légy kész ${formatTime(mine.leaveAt)}-kor` : `Indulj ${formatTime(mine.leaveAt)}-kor`}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {mine.plan.kind === "driver"
                      ? `Te vezeted: ${mine.car?.plate}${mine.car?.model ? ` (${mine.car.model})` : ""}`
                      : mine.plan.kind === "pickup"
                        ? `${mine.car?.driverName ?? "?"} vesz fel: ${mine.car?.plate}`
                        : `${mine.origin ?? "otthonról"} → ${mine.target?.place === "venue" ? nextEvent.venue?.name ?? "helyszín" : "próbaterem"}${mine.ep.travelMin != null ? ` · ${mine.ep.travelMin} perc` : ""}${mine.plan.kind === "passenger" ? ` · utána ${mine.car?.plate}` : ""}`}
                  </div>
                </>
              ) : (
                <span className="text-sm text-muted-foreground">{mine.ep.travelNote ?? "Még nincs számolt indulási időd."}</span>
              )}
            </div>
          )}
          <ol className="flex flex-col gap-0.5 text-sm">
            {nextEvent.timeline.steps
              .filter((s) => s.start)
              .map((s) => (
                <li key={s.id} className={s.kind === "show" ? "font-semibold" : ""}>
                  <span className="mr-3 font-mono tabular-nums">{formatTime(s.start!)}</span>
                  {s.label}
                </li>
              ))}
          </ol>
          {mine?.car && (() => {
            const myCar = nextEvent.boards.out.cars.find((c) => c.plate === mine.car!.plate);
            return myCar && myCar.bundles.length > 0 ? (
              <p className="mt-3 text-sm"><span className="font-medium">Az autóban:</span> {myCar.bundles.map((b) => b.name).join(", ")}</p>
            ) : null;
          })()}
          {(() => {
            const bring = nextEvent.boards.out.broughtBy.filter((b) => b.personName === me.name);
            return bring.length > 0 ? (
              <p className="mt-1 text-sm"><span className="font-medium">Te hozod:</span> {bring.map((b) => b.name).join(", ")}</p>
            ) : null;
          })()}
        </Link>
      ) : (
        <p className="mb-4 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
          Nincs közelgő esemény. <Link href="/esemenyek/uj" className="underline">Új esemény</Link>
        </p>
      )}
      {!setupDone && (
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
      )}
    </>
  );
}
