import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { SizeBadge } from "@/components/size-badge";
import { asc, count, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { EmptyState, ListRow, PageHeader } from "@/components/page-header";
import { currentLocations, locationNamer } from "@/lib/gear-server";
import type { Loc } from "@/lib/gear";
import { cn } from "@/lib/utils";

/** ?hol= practice_room | car | person:<id> */
const matches = (loc: Loc | undefined, hol: string | undefined) =>
  !hol ||
  (hol === "practice_room" && (!loc || loc.type === "practice_room")) ||
  (hol === "car" && loc?.type === "car") ||
  (hol.startsWith("person:") && loc?.type === "person_home" && loc.personId === hol.slice(7));

export default async function BundlesPage({ searchParams }: PageProps<"/cuccok">) {
  const { hol: raw } = await searchParams;
  const hol = typeof raw === "string" ? raw : undefined;
  const [rows, current, nameLoc, members] = await Promise.all([
    db
      .select({ bundle: schema.bundle, homePerson: schema.person.name, items: count(schema.bundleItem.id) })
      .from(schema.bundle)
      .leftJoin(schema.person, eq(schema.bundle.homePersonId, schema.person.id))
      .leftJoin(schema.bundleItem, eq(schema.bundleItem.bundleId, schema.bundle.id))
      .groupBy(schema.bundle.id, schema.person.name)
      .orderBy(asc(schema.bundle.name)),
    currentLocations(),
    locationNamer(),
    db
      .select({ id: schema.person.id, name: schema.person.name })
      .from(schema.person)
      .where(eq(schema.person.role, "member"))
      .orderBy(asc(schema.person.name)),
  ]);
  const shown = rows.filter((r) => matches(current.get(r.bundle.id), hol));
  const countFor = (h: string) => rows.filter((r) => matches(current.get(r.bundle.id), h)).length;
  const filters = [
    { value: undefined, label: "Mind", n: rows.length },
    { value: "practice_room", label: "Próbaterem", n: countFor("practice_room") },
    { value: "car", label: "Autókban", n: countFor("car") },
    ...members.map((m) => ({ value: `person:${m.id}`, label: `${m.name} otthon`, n: countFor(`person:${m.id}`) })),
  ];

  return (
    <>
      <PageHeader title="Cuccok" newHref="/cuccok/uj" />
      {rows.length > 0 && (
        <nav className="mb-3 flex flex-wrap gap-1.5" aria-label="Szűrés hely szerint">
          {filters.map((f) => (
            <Link
              key={f.label}
              href={f.value ? `/cuccok?hol=${encodeURIComponent(f.value)}` : "/cuccok"}
              className={cn(
                "rounded-full border px-3 py-1 text-sm",
                hol === f.value ? "border-amber-600 bg-amber-600 text-white" : "hover:bg-amber-50 dark:hover:bg-amber-950/40",
                f.n === 0 && hol !== f.value && "text-muted-foreground",
              )}
            >
              {f.label} <span className="tabular-nums opacity-70">{f.n}</span>
            </Link>
          ))}
        </nav>
      )}
      {rows.length === 0 ? (
        <EmptyState>Még nincs cucc. Csoportosítsd a felszerelést pakolható egységekre (pl. „Basszusláda”, „Dob hardver”).</EmptyState>
      ) : shown.length === 0 ? (
        <EmptyState>Itt most nincs cucc.</EmptyState>
      ) : (
        <div className="flex flex-col gap-2">
          {shown.map(({ bundle, homePerson, items }) => (
            <ListRow
              key={bundle.id}
              href={`/cuccok/${bundle.id}`}
              leading={<Avatar kind="bundle" name={bundle.name} pictureId={bundle.pictureId} size="md" />}
              title={bundle.name}
              right={<SizeBadge size={bundle.size} />}
              meta={[
                `most: ${nameLoc(current.get(bundle.id) ?? null)}`,
                bundle.home === "practice_room" ? "helye: próbaterem" : `helye: ${homePerson ?? "?"} otthona`,
                `${items} tétel`,
              ].join(" · ")}
            />
          ))}
        </div>
      )}
    </>
  );
}
