"use client";

import Link from "next/link";
import { useRef, useTransition } from "react";
import { Plus } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { SizeBadge } from "@/components/size-badge";
import { PickDialog, type PickGroup } from "@/components/pick-dialog";
import { Button } from "@/components/ui/button";
import { RemoveCorner } from "@/components/remove-corner";
import { Input } from "@/components/ui/input";
import type { BundleSize } from "@/db/schema";
import { addItemToContainers, addToContainer, createItemInContainer, removeFromContainer } from "./actions";

export type GearRef = { id: string; name: string; pictureId: string | null; size?: BundleSize | null; sub?: string | null };

/** A container's contents: list with remove, tick existing items to add, or type a new one. */
export function ContainerContents({
  containerId,
  containerName,
  contents,
  candidates,
  people,
}: {
  containerId: string;
  containerName: string;
  contents: GearRef[];
  /** items not in this container yet, split by whether they are loose or already in another one */
  candidates: PickGroup[];
  /** names for the place / owner filters */
  people: { id: string; name: string }[];
}) {
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const create = () => {
    const name = input.current?.value.trim();
    if (!name) return;
    start(async () => {
      await createItemInContainer(containerId, name);
      if (input.current) input.current.value = "";
      input.current?.focus();
    });
  };
  return (
    <div className="flex flex-col gap-2" aria-busy={pending}>
      {contents.length === 0 ? (
        <p className="text-sm text-muted-foreground">Még üres. Tegyél bele meglévő tárgyakat, vagy írj be újat.</p>
      ) : (
        <ul className="flex flex-col gap-2" data-testid="contents">
          {contents.map((it) => (
            <li key={it.id} className="relative flex items-center gap-3 overflow-hidden rounded-xl border p-2 pr-12">
              <Link href={`/cuccok/${it.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg hover:bg-muted/50">
                <Avatar kind="bundle" name={it.name} pictureId={it.pictureId} size="lg" className="rounded-lg" />
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="truncate text-base font-medium">{it.name}</span>
                  <span className="flex items-center gap-2">
                    <SizeBadge size={it.size} />
                    {it.sub && <span className="truncate text-xs text-amber-800 dark:text-amber-400">{it.sub}</span>}
                  </span>
                </span>
              </Link>
              <RemoveCorner
                label={`${it.name} kivétele`}
                disabled={pending}
                onConfirm={() => start(() => removeFromContainer(containerId, it.id))}
              >
                Kiveszed a(z) <strong>{it.name}</strong> tárgyat a(z) <strong>{containerName}</strong> csomagból?
              </RemoveCorner>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-2">
        <PickDialog
          label="tárgyak"
          title="Mi kerüljön bele?"
          groups={candidates}
          testId="add-items"
          // Only items go into a csomag: no type switch.
          filters={{ people, noTypes: true }}
          onConfirm={(ids) => start(() => addToContainer(containerId, ids))}
        />
        <form
          className="flex w-full items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <Input ref={input} name="newItem" placeholder="Új tárgy neve, pl. lábgép" aria-label="Új tárgy neve" disabled={pending} className="h-11 text-base" />
          <Button type="submit" variant="outline" size="lg" disabled={pending} className="h-11 px-4">
            <Plus /> Új
          </Button>
        </form>
      </div>
    </div>
  );
}

/** An item's containers: list with remove, tick containers to put it in. */
export function ItemContainers({ itemId, itemName, containers, candidates }: { itemId: string; itemName: string; containers: GearRef[]; candidates: PickGroup[] }) {
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-2" aria-busy={pending}>
      {containers.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nincs csomagban, magában utazik.</p>
      ) : (
        <ul className="flex flex-col gap-2" data-testid="containers">
          {containers.map((c) => (
            <li key={c.id} className="relative flex items-center gap-3 overflow-hidden rounded-xl border p-2 pr-12">
              <Link href={`/cuccok/${c.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg hover:bg-muted/50">
                <Avatar kind="container" name={c.name} pictureId={c.pictureId} size="lg" className="rounded-lg" />
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="truncate text-base font-medium">{c.name}</span>
                  <SizeBadge size={c.size} />
                </span>
              </Link>
              <RemoveCorner
                label={`Kivétel ebből: ${c.name}`}
                disabled={pending}
                onConfirm={() => start(() => removeFromContainer(c.id, itemId))}
              >
                Kiveszed a(z) <strong>{itemName}</strong> tárgyat a(z) <strong>{c.name}</strong> csomagból?
              </RemoveCorner>
            </li>
          ))}
        </ul>
      )}
      <PickDialog
        label="csomagba"
        title="Melyik csomagba kerüljön?"
        groups={candidates}
        testId="add-to-containers"
        onConfirm={(ids) => start(() => addItemToContainers(itemId, ids))}
      />
      {containers.length > 1 && (
        <p className="text-xs text-amber-800 dark:text-amber-400">
          Több csomagban is benne van. Ha egy sablonba több ilyen csomag kerül, figyelmeztetünk.
        </p>
      )}
    </div>
  );
}
