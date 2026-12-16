import type { BundleSize } from "@/db/schema";
import { bundleSizeLabel, bundleSizeShort } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** Opaque, so the badge reads the same on a photo as on a card. */
const STYLE: Record<BundleSize, string> = {
  small: "border-teal-300 bg-teal-50 text-teal-800 dark:border-teal-700 dark:bg-teal-950 dark:text-teal-300",
  medium: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-300",
  large: "border-orange-400 bg-orange-100 text-orange-900 dark:border-orange-700 dark:bg-orange-950 dark:text-orange-200",
  xlarge: "border-rose-400 bg-rose-100 text-rose-900 dark:border-rose-700 dark:bg-rose-950 dark:text-rose-200",
};

/**
 * S / M / L / XL marker, always a square; the full word is in the tooltip and for screen
 * readers. `big` is for picture corners.
 */
export function SizeBadge({ size, className, big }: { size: BundleSize | null | undefined; className?: string; big?: boolean }) {
  if (!size) return null;
  return (
    <span
      title={bundleSizeLabel[size]}
      aria-label={`Méret: ${bundleSizeLabel[size]}`}
      data-size={size}
      className={cn(
        "inline-flex aspect-square shrink-0 items-center justify-center rounded border font-mono leading-none font-semibold",
        big ? "size-9 rounded-md text-sm" : cn("size-5", size === "xlarge" ? "text-[9px]" : "text-[11px]"),
        STYLE[size],
        className,
      )}
    >
      {bundleSizeShort[size]}
    </span>
  );
}
