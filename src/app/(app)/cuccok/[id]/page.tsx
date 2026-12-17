import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { Avatar } from "@/components/avatar";
import type { PickGroup } from "@/components/pick-dialog";
import { gearKindLabel } from "@/lib/labels";
import { Modal } from "@/components/modal";
import { GearPicture, bySizeThenName } from "@/components/gear-picture";
import { Car, Home, MoveRight, Pencil, Users, Warehouse } from "lucide-react";
import { db, schema } from "@/db";
import { ActionForm, Field, NativeSelect } from "@/components/form";
import { PageHeader } from "@/components/page-header";
import { Input } from "@/components/ui/input";
import { DateTime24 } from "@/components/datetime24";
import { isUuid } from "@/lib/form-data";
import { locFromRow } from "@/lib/gear";
import { currentLocations, gearContents, locationNamer } from "@/lib/gear-server";
import { formatDateTime } from "@/lib/time";
import { moveBundle } from "../actions";
import { BundleForm } from "../bundle-form";
import { ContainerContents, ItemContainers, type GearRef } from "../contents-editor";

export default async function EditBundlePage({ params }: PageProps<"/cuccok/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [[bundle], all, contents, moves, cars, people, current, nameLoc] = await Promise.all([
    db.select().from(schema.bundle).where(eq(schema.bundle.id, id)),
    db
      .select({
        id: schema.bundle.id,
        name: schema.bundle.name,
        kind: schema.bundle.kind,
        size: schema.bundle.size,
        pictureId: schema.bundle.pictureId,
        home: schema.bundle.home,
        homePersonId: schema.bundle.homePersonId,
        ownerId: schema.bundle.ownerId,
      })
      .from(schema.bundle)
      .orderBy(asc(schema.bundle.name)),
    gearContents(),
    db
      .select({ move: schema.bundleMove, by: schema.person.name, eventId: schema.event.id, venue: schema.venue.name })
      .from(schema.bundleMove)
      .leftJoin(schema.person, eq(schema.bundleMove.byPersonId, schema.person.id))
      .leftJoin(schema.event, eq(schema.bundleMove.eventId, schema.event.id))
      .leftJoin(schema.venue, eq(schema.event.venueId, schema.venue.id))
      .where(eq(schema.bundleMove.bundleId, id))
      .orderBy(desc(schema.bundleMove.at))
      .limit(30),
    db.select({ id: schema.car.id, plate: schema.car.plate }).from(schema.car).orderBy(asc(schema.car.plate)),
    db.select({ id: schema.person.id, name: schema.person.name, pictureId: schema.person.pictureId, color: schema.person.color }).from(schema.person).orderBy(asc(schema.person.name)),
    currentLocations([id]),
    locationNamer(),
  ]);
  if (!bundle) notFound();
  const owner = bundle.ownerId ? people.find((p) => p.id === bundle.ownerId) : undefined;
  const now = new Date();
  const byId = new Map(all.map((b) => [b.id, b]));
  const ref = (bid: string, sub?: string | null): GearRef => {
    const b = byId.get(bid)!;
    return { id: bid, name: b.name, pictureId: b.pictureId, size: b.size, sub };
  };
  const containersOf = (bid: string) => (contents.byItem.get(bid) ?? []).filter((c) => byId.has(c));
  const isContainer = bundle.kind === "container";
  const inside = isContainer
    ? (contents.byContainer.get(id) ?? [])
        .filter((i) => byId.has(i))
        .sort((x, y) => bySizeThenName(byId.get(x)!, byId.get(y)!))
    : [];
  const insideSet = new Set(inside);
  const containerNames = (bid: string, except?: string) =>
    containersOf(bid).filter((c) => c !== except).map((c) => byId.get(c)!.name).join(", ");
  const pick = (b: { id: string; name: string; pictureId: string | null }, kind: "bundle" | "container", sub?: string | null) => ({
    id: b.id,
    label: b.name,
    sub: sub || null,
    avatar: <Avatar kind={kind} name={b.name} pictureId={b.pictureId} size="xs" />,
  });
  // Container page: items not in it yet, loose ones first; as gear cards, with the cucc filters.
  const freeItems = all.filter((b) => b.kind === "item" && !insideSet.has(b.id));
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const itemCard = (b: (typeof all)[number], sub?: string | null) => ({
    id: b.id,
    label: b.name,
    sub:
      [sub, b.home === "person_home" ? `${nameOf.get(b.homePersonId ?? "") ?? "?"} otthon` : null, b.ownerId ? `${nameOf.get(b.ownerId) ?? "?"} cucca` : null]
        .filter(Boolean)
        .join(" · ") || null,
    gear: { pictureId: b.pictureId, container: false, size: b.size },
    filter: { name: b.name, kind: b.kind, home: b.home, homePersonId: b.homePersonId, ownerId: b.ownerId },
  });
  const itemCandidates: PickGroup[] = [
    { title: "Különálló tárgyak", items: freeItems.filter((b) => !containersOf(b.id).length).map((b) => itemCard(b)) },
    { title: "Már másik csomagban", items: freeItems.filter((b) => containersOf(b.id).length).map((b) => itemCard(b, `${containerNames(b.id)} csomagban`)) },
  ];
  // Item page: containers it isn't in yet.
  const myContainers = isContainer ? [] : containersOf(id);
  const containerCandidates: PickGroup[] = [
    { title: "Csomagok", items: all.filter((b) => b.kind === "container" && !myContainers.includes(b.id)).map((b) => pick(b, "container")) },
  ];
  const loc = current.get(id) ?? null;
  const LocIcon = !loc || loc.type === "practice_room" ? Warehouse : loc.type === "car" ? Car : Home;
  return (
    <div className="max-w-xl">
      <PageHeader title={bundle.name} back="/cuccok">
        <Modal label="Szerkesztés" iconOnly icon={<Pencil />} title={`${gearKindLabel[bundle.kind]} szerkesztése`} testId="edit">
          <BundleForm bundle={bundle} contentCount={inside.length} />
        </Modal>
      </PageHeader>
      <div className="-mt-2 mb-4 flex flex-col gap-2">
        <GearPicture
          big
          showKind
          pictureId={bundle.pictureId}
          name={bundle.name}
          kind={bundle.kind}
          size={bundle.size}
          owner={
            owner ? (
              <span title={`${owner.name} cucca`} aria-label={`${owner.name} cucca`} data-testid="owner-mark">
                <Avatar name={owner.name} seed={owner.id} pictureId={owner.pictureId} color={owner.color} size="md" />
              </span>
            ) : (
              <span
                className="flex size-9 items-center justify-center rounded-full border-2 border-amber-400/70 bg-amber-500/25 text-amber-200"
                title="Közös"
                aria-label="Közös"
                data-testid="owner-mark"
              >
                <Users className="size-5" aria-hidden />
              </span>
            )
          }
        />
        {bundle.notes && <p className="text-sm text-foreground/80">{bundle.notes}</p>}
      </div>

      <section id="tartalom" className="mb-4 rounded-xl border p-4">
        <h2 className="mb-3 text-sm font-medium">{isContainer ? `Tartalma (${inside.length})` : "Csomagokban"}</h2>
        {isContainer ? (
          <ContainerContents
            containerId={id}
            containerName={bundle.name}
            contents={inside.map((i) => ref(i, containerNames(i, id) ? `ebben is: ${containerNames(i, id)}` : null))}
            candidates={itemCandidates}
            people={people.map((p) => ({ id: p.id, name: p.name }))}
          />
        ) : (
          <ItemContainers itemId={id} itemName={bundle.name} containers={myContainers.map((c) => ref(c))} candidates={containerCandidates} />
        )}
      </section>

      <section className="rounded-xl border p-4" data-testid="location">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <LocIcon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-xs text-muted-foreground">
              Most itt van{!isContainer && myContainers.length > 0 && " (a csomagjával)"}
            </div>
            <div className="truncate text-lg font-medium" data-testid="current-location">
              {nameLoc(loc)}
            </div>
          </div>
          <Modal label="Áthelyezés" icon={<MoveRight />} title={`Hová került: ${bundle.name}?`} testId="move" className="h-11 px-4 text-sm">
            <MoveForm bundleId={id} cars={cars} people={people} />
          </Modal>
        </div>
        {moves.length > 0 && (
          <details className="mt-3 border-t pt-2">
            <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">Előzmények ({moves.length})</summary>
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {moves.map(({ move, by, eventId, venue }) => (
                <li key={move.id} className={move.at > now ? "text-muted-foreground" : undefined}>
                  <span className="tabular-nums">{formatDateTime(move.at)}</span> → {nameLoc(locFromRow(move))}
                  {move.source === "event" ? (
                    <a href={`/esemenyek/${eventId}`} className="ml-1 underline">({venue ?? "esemény"})</a>
                  ) : (
                    <span className="ml-1 text-muted-foreground">({by ?? "kézzel"}{move.note ? `: ${move.note}` : ""})</span>
                  )}
                  {move.at > now && <span className="ml-1 text-xs">· tervezett</span>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </div>
  );
}

/** Manual move ("the bass amp is now at Bence's"), shared by items and containers. */
function MoveForm({ bundleId, cars, people }: { bundleId: string; cars: { id: string; plate: string }[]; people: { id: string; name: string }[] }) {
  return (
    <ActionForm action={moveBundle} submitLabel="Áthelyezés" className="gap-3">
      <input type="hidden" name="bundleId" value={bundleId} />
      <Field label="Hová került?" htmlFor="to">
        <NativeSelect id="to" name="to" defaultValue="">
          <option value="">Válassz…</option>
          <option value="practice_room">Próbaterem</option>
          <optgroup label="Autóban">
            {cars.map((c) => (
              <option key={c.id} value={`car:${c.id}`}>{c.plate}</option>
            ))}
          </optgroup>
          <optgroup label="Valakinél otthon">
            {people.map((p) => (
              <option key={p.id} value={`person:${p.id}`}>{p.name}</option>
            ))}
          </optgroup>
        </NativeSelect>
      </Field>
      <Field label="Mikor?" htmlFor="at" hint="Üresen hagyva: most">
        <DateTime24 id="at" name="at" />
      </Field>
      <Field label="Megjegyzés" htmlFor="note">
        <Input id="note" name="note" placeholder="pl. javításra vitte" />
      </Field>
    </ActionForm>
  );
}
