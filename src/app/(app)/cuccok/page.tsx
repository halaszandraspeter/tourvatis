import Link from "next/link";
import { Plus } from "lucide-react";
import { GearPicture, bySizeThenName } from "@/components/gear-picture";
import { Avatar } from "@/components/avatar";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { EmptyState, PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { currentLocations, gearContents, locationNamer } from "@/lib/gear-server";
import type { Loc } from "@/lib/gear";
import { FilterBar } from "./filter-bar";
import { groupSame } from "@/lib/gear-tree";

/** ?hol= practice_room | car | person:<id> */
const matches = (loc: Loc | undefined, hol: string | undefined) =>
  !hol ||
  (hol === "practice_room" && (!loc || loc.type === "practice_room")) ||
  (hol === "car" && loc?.type === "car") ||
  (hol.startsWith("person:") && loc?.type === "person_home" && loc.personId === hol.slice(7));

type Tipus = "container" | "item" | undefined;

export default async function BundlesPage({ searchParams }: PageProps<"/cuccok">) {
  const { hol: rawHol, tipus: rawTipus, q: rawQ, rend, kie: rawKie } = await searchParams;
  /** whose it is: "kozos" or a person's id */
  const kie = typeof rawKie === "string" ? rawKie : "";
  const byName = rend === "nev";
  const q = typeof rawQ === "string" ? rawQ.trim().toLocaleLowerCase("hu") : "";
  const hol = typeof rawHol === "string" ? rawHol : undefined;
  const tipus: Tipus = rawTipus === "container" || rawTipus === "item" ? rawTipus : undefined;
  const [rows, contents, current, nameLoc, members, everyone] = await Promise.all([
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
    db.select({ id: schema.person.id, name: schema.person.name }).from(schema.person).orderBy(asc(schema.person.name)),
  ]);
  const personName = new Map(everyone.map((p) => [p.id, p.name]));
  const ownedBy = (b: { ownerId: string | null }, k: string) => !k || (k === "kozos" ? b.ownerId == null : b.ownerId === k);
  const byId = new Map(rows.map((r) => [r.bundle.id, r.bundle]));
  const containerNames = (id: string) => (contents.byItem.get(id) ?? []).flatMap((c) => byId.get(c)?.name ?? []);
  const isLoose = (id: string) => containerNames(id).length === 0;

  // Without a type filter items sit under their container; with "Tárgyak" every item is listed.
  // Search finds items inside containers too: their container is listed with them.
  const hit = (id: string) => !q || (byId.get(id)?.name.toLocaleLowerCase("hu").includes(q) ?? false);
  const found = (id: string) => hit(id) || (!tipus && (contents.byContainer.get(id) ?? []).some(hit));
  const ofType = rows.filter(
    (r) => (tipus ? r.bundle.kind === tipus : r.bundle.kind === "container" || isLoose(r.bundle.id)) && found(r.bundle.id) && ownedBy(r.bundle, kie),
  );
  // Bigger things first (they matter most when packing), then by name — or simply by name.
  const order = (a: { name: string; size: (typeof rows)[number]["bundle"]["size"] }, b: typeof a) =>
    byName ? a.name.localeCompare(b.name, "hu") : bySizeThenName(a, b);
  const shown = ofType.filter((r) => matches(current.get(r.bundle.id), hol)).sort((a, b) => order(a.bundle, b.bundle));
  const nType = (t: Tipus) =>
    rows.filter(
      (r) =>
        (t ? r.bundle.kind === t : r.bundle.kind === "container" || isLoose(r.bundle.id)) &&
        matches(current.get(r.bundle.id), hol) &&
        hit(r.bundle.id) &&
        ownedBy(r.bundle, kie),
    ).length;
  const nHol = (h: string | undefined) => ofType.filter((r) => matches(current.get(r.bundle.id), h)).length;
  const types = [
    { value: "", label: "Mind", n: nType(undefined) },
    { value: "container", label: "Csomagok", n: nType("container") },
    { value: "item", label: "Tárgyak", n: nType("item") },
  ];
  const places = [
    { value: "", label: "Bárhol", n: nHol(undefined) },
    { value: "practice_room", label: "Próbaterem", n: nHol("practice_room") },
    { value: "car", label: "Autókban", n: nHol("car") },
    ...members.map((m) => ({ value: `person:${m.id}`, label: `${m.name} otthon`, n: nHol(`person:${m.id}`) })),
  ];

  // Whose it is: everyone who owns something, counted within the other filters.
  const typeAndPlace = rows.filter(
    (r) =>
      (tipus ? r.bundle.kind === tipus : r.bundle.kind === "container" || isLoose(r.bundle.id)) && found(r.bundle.id) && matches(current.get(r.bundle.id), hol),
  );
  const nKie = (k: string) => typeAndPlace.filter((r) => ownedBy(r.bundle, k)).length;
  const ownerIds = [...new Set(rows.flatMap((r) => (r.bundle.ownerId ? [r.bundle.ownerId] : [])))].sort((x, y) =>
    (personName.get(x) ?? "").localeCompare(personName.get(y) ?? "", "hu"),
  );
  const owners = [
    { value: "", label: "Bárkié", n: nKie("") },
    { value: "kozos", label: "Közös", n: nKie("kozos") },
    ...ownerIds.map((id) => ({ value: id, label: personName.get(id) ?? "?", n: nKie(id) })),
  ];

  return (
    <>
      <PageHeader title="Cuccok">
        <Link href="/cuccok/uj" className={buttonVariants({ size: "lg", variant: "outline" })}>
          <Plus /> Tárgy
        </Link>
        <Link href="/cuccok/uj?tipus=container" className={buttonVariants({ size: "lg" })}>
          <Plus /> Csomag
        </Link>
      </PageHeader>
      {rows.length > 0 && <FilterBar types={types} places={places} owners={owners} total={shown.length} sort={byName ? "nev" : ""} />}
      {rows.length === 0 ? (
        <EmptyState>
          Még nincs cucc. Vegyél fel tárgyakat (gitár, lábgép), és csomagokat (tok, láda), amikbe a tárgyak kerülnek.
        </EmptyState>
      ) : shown.length === 0 ? (
        <EmptyState>Itt most nincs ilyen cucc.</EmptyState>
      ) : (
        <div className="flex flex-col gap-3" data-testid="gear-list">
          {shown.map(({ bundle, homePerson }) => {
            const container = bundle.kind === "container";
            const inside = container
              ? (contents.byContainer.get(bundle.id) ?? []).flatMap((i) => byId.get(i) ?? []).sort(order)
              : [];
            const inNames = container ? [] : containerNames(bundle.id);
            return (
              <div
                key={bundle.id}
                data-kind={bundle.kind}
                data-name={bundle.name}
                className="overflow-hidden rounded-xl border bg-card shadow-sm ring-1 ring-black/5 dark:border-white/10"
              >
                <Link href={`/cuccok/${bundle.id}`} className="flex items-stretch gap-3 p-2.5 hover:bg-muted/40">
                  <GearPicture pictureId={bundle.pictureId} name={bundle.name} kind={bundle.kind} size={bundle.size} />
                  <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
                    <div className="flex items-start gap-2">
                      <span className="min-w-0 flex-1 truncate text-base font-semibold">{bundle.name}</span>
                      {container && (
                        <span
                          className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-700 tabular-nums dark:text-amber-300"
                          title={`${inside.length} tárgy van benne`}
                          aria-label={`${inside.length} tárgy van benne`}
                          data-testid="count"
                        >
                          {inside.length}
                        </span>
                      )}
                    </div>
                    <span className="truncate text-sm text-muted-foreground">
                      most: <span className="text-foreground/90">{nameLoc(current.get(bundle.id) ?? null)}</span>
                    </span>
                    <span className="truncate text-sm text-muted-foreground" data-testid="owner">
                      kié: <span className="text-foreground/90">{bundle.ownerId ? (personName.get(bundle.ownerId) ?? "?") : "közös"}</span>
                    </span>
                    <span className="truncate text-sm text-muted-foreground">
                      helye:{" "}
                      {inNames.length ? `${inNames.join(", ")} csomagban` : bundle.home === "practice_room" ? "próbaterem" : `${homePerson ?? "?"} otthona`}
                    </span>
                  </div>
                </Link>
                {container && inside.length > 0 && tipus !== "container" && (
                  <ul className="flex flex-wrap gap-1.5 border-t bg-muted/30 px-3 py-2.5" data-testid="inside">
                    {/* Identical items (same name, no / same picture) as one chip with how many. */}
                    {groupSame(inside).map(({ item: it, count }) => (
                      <li key={it.id}>
                        <Link
                          href={`/cuccok/${it.id}`}
                          className="inline-flex items-center gap-2 rounded-full border bg-background py-1 pr-3.5 pl-1 text-base hover:bg-muted"
                        >
                          <Avatar kind="bundle" name={it.name} pictureId={it.pictureId} size="md" className="rounded-full" /> {it.name}
                          {count > 1 && (
                            <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-xs font-semibold text-amber-700 tabular-nums dark:text-amber-300" aria-label={`${count} darab`} data-testid="same-count">
                              {count} db
                            </span>
                          )}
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
