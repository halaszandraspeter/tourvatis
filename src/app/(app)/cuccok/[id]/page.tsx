import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { Avatar } from "@/components/avatar";
import type { PickGroup } from "@/components/pick-dialog";
import { gearKindLabel } from "@/lib/labels";
import { db, schema } from "@/db";
import { ActionForm, DeleteForm, Field, NativeSelect } from "@/components/form";
import { PageHeader } from "@/components/page-header";
import { Input } from "@/components/ui/input";
import { DateTime24 } from "@/components/datetime24";
import { Separator } from "@/components/ui/separator";
import { isUuid } from "@/lib/form-data";
import { locFromRow } from "@/lib/gear";
import { currentLocations, gearContents, locationNamer } from "@/lib/gear-server";
import { formatDateTime } from "@/lib/time";
import { deleteBundle, moveBundle } from "../actions";
import { BundleForm } from "../bundle-form";
import { ContainerContents, ItemContainers, type GearRef } from "../contents-editor";

export default async function EditBundlePage({ params }: PageProps<"/cuccok/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [[bundle], all, contents, moves, cars, people, current, nameLoc] = await Promise.all([
    db.select().from(schema.bundle).where(eq(schema.bundle.id, id)),
    db
      .select({ id: schema.bundle.id, name: schema.bundle.name, kind: schema.bundle.kind, size: schema.bundle.size, pictureId: schema.bundle.pictureId })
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
    db.select({ id: schema.person.id, name: schema.person.name }).from(schema.person).orderBy(asc(schema.person.name)),
    currentLocations([id]),
    locationNamer(),
  ]);
  if (!bundle) notFound();
  const now = new Date();
  const byId = new Map(all.map((b) => [b.id, b]));
  const ref = (bid: string, sub?: string | null): GearRef => {
    const b = byId.get(bid)!;
    return { id: bid, name: b.name, pictureId: b.pictureId, size: b.size, sub };
  };
  const containersOf = (bid: string) => (contents.byItem.get(bid) ?? []).filter((c) => byId.has(c));
  const isContainer = bundle.kind === "container";
  const inside = isContainer ? (contents.byContainer.get(id) ?? []).filter((i) => byId.has(i)) : [];
  const insideSet = new Set(inside);
  const containerNames = (bid: string, except?: string) =>
    containersOf(bid).filter((c) => c !== except).map((c) => byId.get(c)!.name).join(", ");
  const pick = (b: { id: string; name: string; pictureId: string | null }, kind: "bundle" | "container", sub?: string | null) => ({
    id: b.id,
    label: b.name,
    sub: sub || null,
    avatar: <Avatar kind={kind} name={b.name} pictureId={b.pictureId} size="xs" />,
  });
  // Container page: items not in it yet, loose ones first.
  const freeItems = all.filter((b) => b.kind === "item" && !insideSet.has(b.id));
  const itemCandidates: PickGroup[] = [
    { title: "Különálló tárgyak", items: freeItems.filter((b) => !containersOf(b.id).length).map((b) => pick(b, "bundle")) },
    { title: "Már másik csomagban", items: freeItems.filter((b) => containersOf(b.id).length).map((b) => pick(b, "bundle", containerNames(b.id))) },
  ];
  // Item page: containers it isn't in yet.
  const myContainers = isContainer ? [] : containersOf(id);
  const containerCandidates: PickGroup[] = [
    { title: "Csomagok", items: all.filter((b) => b.kind === "container" && !myContainers.includes(b.id)).map((b) => pick(b, "container")) },
  ];
  return (
    <div className="max-w-xl">
      <PageHeader title={bundle.name} back="/cuccok" />
      <p className="-mt-2 mb-4 text-sm text-muted-foreground">
        {gearKindLabel[bundle.kind]}
        {!isContainer && myContainers.length > 0 && ` · csomagban: ${containerNames(id)}`}
      </p>

      <section id="tartalom" className="mb-6 rounded-xl border p-4">
        <h2 className="mb-3 text-sm font-medium">{isContainer ? `Tartalma (${inside.length})` : "Csomagokban"}</h2>
        {isContainer ? (
          <ContainerContents
            containerId={id}
            contents={inside.map((i) => ref(i, containerNames(i, id) ? `ebben is: ${containerNames(i, id)}` : null))}
            candidates={itemCandidates}
          />
        ) : (
          <ItemContainers itemId={id} containers={myContainers.map((c) => ref(c))} candidates={containerCandidates} />
        )}
      </section>

      <section className="mb-6 rounded-xl border p-4">
        <div className="text-sm text-muted-foreground">
          Most itt van{!isContainer && myContainers.length > 0 && " (a csomagjával együtt, hacsak külön nem vitték)"}
        </div>
        <div className="mb-3 text-lg font-medium" data-testid="current-location">
          {nameLoc(current.get(id) ?? null)}
        </div>
        <ActionForm action={moveBundle} submitLabel="Áthelyezés" className="gap-3">
          <input type="hidden" name="bundleId" value={id} />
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
        {moves.length > 0 && (
          <ul className="mt-4 flex flex-col gap-1 border-t pt-3 text-sm">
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
        )}
      </section>

      <BundleForm bundle={bundle} />
      <Separator className="my-6" />
      <DeleteForm action={deleteBundle} id={bundle.id} confirmText={`Biztosan törlöd: ${bundle.name}?`} />
    </div>
  );
}
