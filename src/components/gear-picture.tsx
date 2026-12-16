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
  className?: string;
}) {
  const Icon = kind === "container" ? Briefcase : Package;
  return (
    <div
      className={cn("relative shrink-0 overflow-hidden border border-amber-500/30 bg-amber-500/10", big ? "aspect-square w-full rounded-xl" : "size-20 rounded-lg", className)}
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
      {/* Overlays sit a little inside the edge, so no sliver of the photo shows around rounded corners. */}
      {showKind && (
        <span className="absolute top-2.5 left-2.5 rounded-md bg-black/75 px-2.5 py-1 text-sm font-medium text-white">{gearKindLabel[kind]}</span>
      )}
      {size && <SizeBadge size={size} big={big} className={cn("absolute shadow-sm", big ? "right-2.5 bottom-2.5" : "right-1.5 bottom-1.5")} />}
    </div>
  );
}

/** Larger first: XL, L, M, S, then unsized; same size by name. */
const RANK: Record<BundleSize, number> = { xlarge: 0, large: 1, medium: 2, small: 3 };
export const bySizeThenName = <T extends { name: string; size: BundleSize | null }>(a: T, b: T) =>
  (a.size ? RANK[a.size] : 4) - (b.size ? RANK[b.size] : 4) || a.name.localeCompare(b.name, "hu");
