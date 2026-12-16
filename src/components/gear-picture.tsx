import { Briefcase, Package } from "lucide-react";
import type { BundleSize, GearKind } from "@/db/schema";
import { bundleSizeLabel, bundleSizeShort, gearKindLabel } from "@/lib/labels";

/** Solid size colours for the picture corner (same hues as the small size badges). */
const SIZE_CORNER: Record<BundleSize, string> = {
  small: "bg-teal-600 text-white",
  medium: "bg-amber-400 text-amber-950",
  large: "bg-orange-600 text-white",
  xlarge: "bg-rose-600 text-white",
};
import { cn } from "@/lib/utils";

/**
 * A cucc's picture with its type ("Csomag" / "Tárgy") in the top-left corner and its size in
 * the bottom-right, both on a solid backing so they stay readable on any photo.
 */
export function GearPicture({
  pictureId,
  name,
  kind,
  size,
  big,
  className,
}: {
  pictureId: string | null;
  name: string;
  kind: GearKind;
  size: BundleSize | null;
  /** full-width page header instead of a list thumbnail */
  big?: boolean;
  className?: string;
}) {
  const Icon = kind === "container" ? Briefcase : Package;
  return (
    <div
      className={cn("relative shrink-0 overflow-hidden border border-amber-500/30 bg-amber-500/10", big ? "aspect-[4/3] w-full rounded-xl" : "size-20 rounded-lg", className)}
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
      <span
        className={cn(
          "absolute top-0 left-0 bg-black/75 font-medium text-white",
          big ? "rounded-tl-xl rounded-br-xl px-3 py-1 text-sm" : "rounded-tl-lg rounded-br-lg px-1.5 py-0.5 text-[10px] leading-none",
        )}
      >
        {gearKindLabel[kind]}
      </span>
      {size && (
        <span
          className={cn(
            "absolute right-0 bottom-0 font-mono font-bold",
            SIZE_CORNER[size],
            big ? "rounded-tl-xl rounded-br-xl px-3.5 py-1.5 text-lg" : "rounded-tl-lg rounded-br-lg px-2 py-0.5 text-xs",
          )}
          title={bundleSizeLabel[size]}
          aria-label={`Méret: ${bundleSizeLabel[size]}`}
          data-testid="size-corner"
        >
          {bundleSizeShort[size]}
        </span>
      )}
    </div>
  );
}

/** Larger first: XL, L, M, S, then unsized; same size by name. */
const RANK: Record<BundleSize, number> = { xlarge: 0, large: 1, medium: 2, small: 3 };
export const bySizeThenName = <T extends { name: string; size: BundleSize | null }>(a: T, b: T) =>
  (a.size ? RANK[a.size] : 4) - (b.size ? RANK[b.size] : 4) || a.name.localeCompare(b.name, "hu");
