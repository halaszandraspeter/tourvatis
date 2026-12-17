/**
 * Items and containers: a container (case, bag) holds items; an item may be in several
 * containers. Pure helpers shared by the Cuccok pages, gear templates and event boards.
 */

export type ContentRow = { containerId: string; itemId: string };

export type Contents = {
  /** container id → item ids, in their sort order */
  byContainer: Map<string, string[]>;
  /** item id → ids of the containers it is in */
  byItem: Map<string, string[]>;
};

export function buildContents(rows: ContentRow[]): Contents {
  const byContainer = new Map<string, string[]>();
  const byItem = new Map<string, string[]>();
  for (const r of rows) {
    byContainer.set(r.containerId, [...(byContainer.get(r.containerId) ?? []), r.itemId]);
    byItem.set(r.itemId, [...(byItem.get(r.itemId) ?? []), r.containerId]);
  }
  return { byContainer, byItem };
}

/**
 * Items that a selection would bring more than once: picked on their own and inside a picked
 * container, or inside two picked containers. `sources` are the picked ids that bring it.
 */
export function duplicateItems(selected: Iterable<string>, contents: Contents): { itemId: string; sources: string[] }[] {
  const sources = new Map<string, string[]>();
  const add = (itemId: string, source: string) => sources.set(itemId, [...(sources.get(itemId) ?? []), source]);
  for (const id of new Set(selected)) {
    const inside = contents.byContainer.get(id);
    if (inside) for (const itemId of inside) add(itemId, id);
    else add(id, id);
  }
  return [...sources].filter(([, s]) => s.length > 1).map(([itemId, s]) => ({ itemId, sources: s }));
}

/** True when one of the item's containers is in `ids` (so the item travels inside it). */
export const insideAny = (itemId: string, ids: Set<string>, contents: Contents) =>
  (contents.byItem.get(itemId) ?? []).some((c) => ids.has(c));

/**
 * A container's items for display: ones with the same name (ignoring case and spaces) become
 * one entry with how many there are, shown with the first one's picture. (Pictures can't be
 * compared: each upload is stored as its own copy, even of the same photo.)
 */
export function groupSame<T extends { name: string }>(items: T[]): { item: T; count: number }[] {
  const groups = new Map<string, { item: T; count: number }>();
  for (const it of items) {
    const key = it.name.trim().replace(/\s+/g, " ").toLocaleLowerCase("hu");
    const g = groups.get(key);
    if (g) g.count++;
    else groups.set(key, { item: it, count: 1 });
  }
  return [...groups.values()];
}
