import type { BundleSize } from "@/db/schema";
import { bundleSizeLabel, bundleSizeShort } from "@/lib/labels";
import { cn } from "@/lib/utils";

const STYLE: Record<BundleSize, string> = {
  small: "border-teal-300 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300",
  medium: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  large: "border-orange-400 bg-orange-100 text-orange-900 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-200",
  xlarge: "border-rose-400 bg-rose-100 text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200",
};

/** On a photo: same colours, a little less see-through so it stays readable on light pictures. */
const ON_PICTURE: Record<BundleSize, string> = {
  small: "bg-teal-50/85 dark:bg-teal-950/75",
  medium: "bg-amber-50/85 dark:bg-amber-950/75",
  large: "bg-orange-100/85 dark:bg-orange-950/75",
  xlarge: "bg-rose-100/85 dark:bg-rose-950/75",
};

/**
 * S / M / L / XL marker, always a square; the full word is in the tooltip and for screen
 * readers. `corner` sits in a picture's bottom-right corner: square-cornered there (the
 * picture's own rounding clips it exactly) and rounded only towards the picture.
 */
export function SizeBadge({
  size,
  className,
  big,
  corner,
}: {
  size: BundleSize | null | undefined;
  className?: string;
  big?: boolean;
  corner?: boolean;
}) {
  if (!size) return null;
  return (
    <span
      title={bundleSizeLabel[size]}
      aria-label={`Méret: ${bundleSizeLabel[size]}`}
      data-size={size}
      className={cn(
        "inline-flex aspect-square shrink-0 items-center justify-center rounded border font-mono leading-none font-semibold",
        big ? "size-14 text-xl" : corner ? "size-6 text-[11px]" : cn("size-5", size === "xlarge" ? "text-[9px]" : "text-[11px]"),
        STYLE[size],
        corner && ON_PICTURE[size],
        corner && "absolute right-0 bottom-0 rounded-none border-0 border-t border-l",
        corner && (big ? "rounded-tl-xl" : "rounded-tl-md"),
        className,
      )}
    >
      {bundleSizeShort[size]}
    </span>
  );
}
