import type { ReactNode } from "react";
import { Briefcase, Package } from "lucide-react";
import type { BundleSize, GearKind } from "@/db/schema";
import { gearKindLabel } from "@/lib/labels";
import { SizeBadge } from "@/components/size-badge";
import { cn } from "@/lib/utils";

/**
 * A cucc's square picture with its size in the bottom-right corner (and optionally its type,
 * "Csomag" / "Tárgy", top left).
 */
export function GearPicture({
  pictureId,
  name,
  kind,
  size,
  big,
  showKind,
  owner,
  className,
}: {
  pictureId: string | null;
  name: string;
  kind: GearKind;
  size: BundleSize | null;
  /** full-width page header instead of a list thumbnail */
  big?: boolean;
  /** show "Csomag" / "Tárgy" on the picture */
  showKind?: boolean;
  /** with showKind: whose it is, in front of the type (a person's picture, or the "közös" mark) */
  owner?: ReactNode;
  className?: string;
}) {
  const Icon = kind === "container" ? Briefcase : Package;
  return (
    <div
      className={cn("relative isolate shrink-0 overflow-hidden bg-amber-500/10", big ? "aspect-square w-full rounded-xl" : "size-20 rounded-lg", className)}
      data-testid={big ? "gear-picture" : undefined}
    >
      {pictureId ? (
        // eslint-disable-next-line @next/next/no-img-element -- small authenticated images, served from our own route
        <img src={`/kep/${pictureId}`} alt={name} loading="lazy" className="size-full object-cover" />
      ) : (
        <span className="flex size-full items-center justify-center text-amber-600 dark:text-amber-400" aria-hidden>
          <Icon className={big ? "size-20" : "size-8"} />
        </span>
      )}
      {/* Corner labels have square outer corners: the picture's own clip rounds them, so their
          edges meet the picture's edge exactly. */}
      {showKind && (
        <span className={cn("absolute top-0 left-0 flex items-center gap-2.5 rounded-br-xl bg-black/75 py-2.5 pr-5 text-xl font-semibold text-white", owner ? "pl-2.5" : "pl-5")} data-testid="kind-label">
          {owner}
          {gearKindLabel[kind]}
        </span>
      )}
      {size && <SizeBadge size={size} big={big} corner />}
      {/* The frame is drawn on top of everything, so it also covers the anti-aliased edge. */}
      <span className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-amber-500/30 ring-inset" aria-hidden />
    </div>
  );
}

/** Larger first: XL, L, M, S, then unsized; same size by name. */
const RANK: Record<BundleSize, number> = { xlarge: 0, large: 1, medium: 2, small: 3 };
export const bySizeThenName = <T extends { name: string; size: BundleSize | null }>(a: T, b: T) =>
  (a.size ? RANK[a.size] : 4) - (b.size ? RANK[b.size] : 4) || a.name.localeCompare(b.name, "hu");
