"use client";

import Link from "next/link";
import { useRef, useTransition } from "react";
import { Plus, X } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { SizeBadge } from "@/components/size-badge";
import { PickDialog, type PickGroup } from "@/components/pick-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BundleSize } from "@/db/schema";
import { addItemToContainers, addToContainer, createItemInContainer, removeFromContainer } from "./actions";

export type GearRef = { id: string; name: string; pictureId: string | null; size?: BundleSize | null; sub?: string | null };

/** A container's contents: list with remove, tick existing items to add, or type a new one. */
export function ContainerContents({
  containerId,
  contents,
  candidates,
}: {
  containerId: string;
  contents: GearRef[];
  /** items not in this container yet, split by whether they are loose or already in another one */
  candidates: PickGroup[];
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
        <ul className="flex flex-col gap-1.5" data-testid="contents">
          {contents.map((it) => (
            <li key={it.id} className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm">
              <Avatar kind="bundle" name={it.name} pictureId={it.pictureId} size="xs" />
              <Link href={`/cuccok/${it.id}`} className="min-w-0 flex-1 truncate hover:underline">
                {it.name}
              </Link>
              {it.sub && <span className="truncate text-xs text-amber-800 dark:text-amber-400">{it.sub}</span>}
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`${it.name} kivétele`}
                disabled={pending}
                onClick={() => start(() => removeFromContainer(containerId, it.id))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <PickDialog
          label="tárgyak"
          title="Mi kerüljön bele?"
          groups={candidates}
          testId="add-items"
          onConfirm={(ids) => start(() => addToContainer(containerId, ids))}
        />
        <form
          className="flex min-w-48 flex-1 items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <Input ref={input} name="newItem" placeholder="Új tárgy neve, pl. lábgép" aria-label="Új tárgy neve" disabled={pending} />
          <Button type="submit" variant="outline" size="sm" disabled={pending}>
            <Plus /> Új
          </Button>
        </form>
      </div>
    </div>
  );
}

/** An item's containers: list with remove, tick containers to put it in. */
export function ItemContainers({ itemId, containers, candidates }: { itemId: string; containers: GearRef[]; candidates: PickGroup[] }) {
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-2" aria-busy={pending}>
      {containers.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nincs csomagban, magában utazik.</p>
      ) : (
        <ul className="flex flex-col gap-1.5" data-testid="containers">
          {containers.map((c) => (
            <li key={c.id} className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm">
              <Avatar kind="container" name={c.name} pictureId={c.pictureId} size="xs" />
              <Link href={`/cuccok/${c.id}`} className="min-w-0 flex-1 truncate hover:underline">
                {c.name}
              </Link>
              <SizeBadge size={c.size} />
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Kivétel ebből: ${c.name}`}
                disabled={pending}
                onClick={() => start(() => removeFromContainer(c.id, itemId))}
              >
                <X />
              </Button>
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
