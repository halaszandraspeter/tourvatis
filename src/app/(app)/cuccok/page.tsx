import Link from "next/link";
import { Briefcase, Package } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { SizeBadge } from "@/components/size-badge";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { EmptyState, ListRow, PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { currentLocations, gearContents, locationNamer } from "@/lib/gear-server";
import type { Loc } from "@/lib/gear";
import { cn } from "@/lib/utils";

/** ?hol= practice_room | car | person:<id> */
const matches = (loc: Loc | undefined, hol: string | undefined) =>
  !hol ||
  (hol === "practice_room" && (!loc || loc.type === "practice_room")) ||
  (hol === "car" && loc?.type === "car") ||
  (hol.startsWith("person:") && loc?.type === "person_home" && loc.personId === hol.slice(7));

type Tipus = "container" | "item" | undefined;

function Chips({ items, active }: { items: { value: string | undefined; label: string; n: number; href: string }[]; active: string | undefined }) {
  return (
    <>
      {items.map((f) => (
        <Link
          key={f.label}
          href={f.href}
          className={cn(
            "rounded-full border px-3 py-1 text-sm",
            active === f.value ? "border-amber-600 bg-amber-600 text-white" : "hover:bg-amber-50 dark:hover:bg-amber-950/40",
            f.n === 0 && active !== f.value && "text-muted-foreground",
          )}
        >
          {f.label} <span className="tabular-nums opacity-70">{f.n}</span>
        </Link>
      ))}
    </>
  );
}

export default async function BundlesPage({ searchParams }: PageProps<"/cuccok">) {
  const { hol: rawHol, tipus: rawTipus } = await searchParams;
  const hol = typeof rawHol === "string" ? rawHol : undefined;
  const tipus: Tipus = rawTipus === "container" || rawTipus === "item" ? rawTipus : undefined;
  const [rows, contents, current, nameLoc, members] = await Promise.all([
    db
      .select({ bundle: schema.bundle, homePerson: schema.person.name })
      .from(schema.bundle)
      .leftJoin(schema.person, eq(schema.bundle.homePersonId, schema.person.id))
      .orderBy(asc(schema.bundle.name)),
    gearContents(),
    currentLocations(),
    locationNamer(),
    db
      .select({ id: schema.person.id, name: schema.person.name })
      .from(schema.person)
      .where(eq(schema.person.role, "member"))
      .orderBy(asc(schema.person.name)),
  ]);
  const byId = new Map(rows.map((r) => [r.bundle.id, r.bundle]));
  const containerNames = (id: string) => (contents.byItem.get(id) ?? []).flatMap((c) => byId.get(c)?.name ?? []);
  const isLoose = (id: string) => containerNames(id).length === 0;

  // Without a type filter items sit under their container; with "Tárgyak" every item is listed.
  const ofType = rows.filter((r) => (tipus ? r.bundle.kind === tipus : r.bundle.kind === "container" || isLoose(r.bundle.id)));
  const shown = ofType.filter((r) => matches(current.get(r.bundle.id), hol));
  const href = (t: Tipus, h: string | undefined) => {
    const q = new URLSearchParams();
    if (t) q.set("tipus", t);
    if (h) q.set("hol", h);
    return q.size ? `/cuccok?${q}` : "/cuccok";
  };
  // Counted in the same units as the list shows: "Mind" counts containers and loose items.
  const nType = (t: Tipus) =>
    rows.filter((r) => (t ? r.bundle.kind === t : r.bundle.kind === "container" || isLoose(r.bundle.id)) && matches(current.get(r.bundle.id), hol)).length;
  const nHol = (h: string | undefined) => ofType.filter((r) => matches(current.get(r.bundle.id), h)).length;
  const typeChips = [
    { value: undefined, label: "Mind", n: nType(undefined), href: href(undefined, hol) },
    { value: "container", label: "Csomagok", n: nType("container"), href: href("container", hol) },
    { value: "item", label: "Tárgyak", n: nType("item"), href: href("item", hol) },
  ];
  const holChips = [
    { value: undefined, label: "Bárhol", n: nHol(undefined), href: href(tipus, undefined) },
    { value: "practice_room", label: "Próbaterem", n: nHol("practice_room"), href: href(tipus, "practice_room") },
    { value: "car", label: "Autókban", n: nHol("car"), href: href(tipus, "car") },
    ...members.map((m) => ({ value: `person:${m.id}`, label: `${m.name} otthon`, n: nHol(`person:${m.id}`), href: href(tipus, `person:${m.id}`) })),
  ];

  return (
    <>
      <PageHeader title="Cuccok">
        <Link href="/cuccok/uj" className={buttonVariants({ size: "lg", variant: "outline" })}>
          <Package /> Tárgy
        </Link>
        <Link href="/cuccok/uj?tipus=container" className={buttonVariants({ size: "lg" })}>
          <Briefcase /> Csomag
        </Link>
      </PageHeader>
      {rows.length > 0 && (
        <div className="mb-3 flex flex-col gap-2">
          <nav className="flex flex-wrap gap-1.5" aria-label="Szűrés típus szerint">
            <Chips items={typeChips} active={tipus} />
          </nav>
          <nav className="flex flex-wrap gap-1.5" aria-label="Szűrés hely szerint">
            <Chips items={holChips} active={hol} />
          </nav>
        </div>
      )}
      {rows.length === 0 ? (
        <EmptyState>
          Még nincs cucc. Vegyél fel tárgyakat (gitár, lábgép), és csomagokat (tok, láda), amikbe a tárgyak kerülnek.
        </EmptyState>
      ) : shown.length === 0 ? (
        <EmptyState>Itt most nincs ilyen cucc.</EmptyState>
      ) : (
        <div className="flex flex-col gap-2" data-testid="gear-list">
          {shown.map(({ bundle, homePerson }) => {
            const container = bundle.kind === "container";
            const inside = container ? (contents.byContainer.get(bundle.id) ?? []).flatMap((i) => byId.get(i) ?? []) : [];
            const inNames = container ? [] : containerNames(bundle.id);
            return (
              <div key={bundle.id} data-kind={bundle.kind} data-name={bundle.name}>
                <ListRow
                  href={`/cuccok/${bundle.id}`}
                  leading={<Avatar kind={container ? "container" : "bundle"} name={bundle.name} pictureId={bundle.pictureId} size="md" />}
                  title={bundle.name}
                  right={<SizeBadge size={bundle.size} />}
                  meta={[
                    container ? `csomag · ${inside.length} tárgy` : inNames.length ? `${inNames.join(", ")} csomagban` : null,
                    `most: ${nameLoc(current.get(bundle.id) ?? null)}`,
                    !inNames.length && (bundle.home === "practice_room" ? "helye: próbaterem" : `helye: ${homePerson ?? "?"} otthona`),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  className={cn(container && inside.length > 0 && "rounded-b-none")}
                />
                {container && inside.length > 0 && tipus !== "container" && (
                  <ul className="flex flex-wrap gap-1.5 rounded-b-xl border border-t-0 bg-muted/30 px-4 py-2.5" data-testid="inside">
                    {inside.map((it) => (
                      <li key={it.id}>
                        <Link
                          href={`/cuccok/${it.id}`}
                          className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2 py-0.5 text-sm hover:bg-muted"
                        >
                          <Avatar kind="bundle" name={it.name} pictureId={it.pictureId} size="xs" /> {it.name}
                          {containerNames(it.id).length > 1 && (
                            <span className="text-xs text-amber-800 dark:text-amber-400" title={`Ezekben is: ${containerNames(it.id).join(", ")}`}>
                              · több csomagban
                            </span>
                          )}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
