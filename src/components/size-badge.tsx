import type { BundleSize } from "@/db/schema";
import { bundleSizeLabel, bundleSizeShort } from "@/lib/labels";
import { cn } from "@/lib/utils";

const STYLE: Record<BundleSize, string> = {
  small: "border-teal-300 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300",
  medium: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  large: "border-orange-400 bg-orange-100 text-orange-900 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-200",
  xlarge: "border-rose-400 bg-rose-100 text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200",
};

/** S / M / L / XL marker; the full word is in the tooltip and for screen readers. */
export function SizeBadge({ size, className }: { size: BundleSize | null | undefined; className?: string }) {
  if (!size) return null;
  return (
    <span
      title={bundleSizeLabel[size]}
      aria-label={`Méret: ${bundleSizeLabel[size]}`}
      className={cn("inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded border px-1 font-mono text-[11px] font-semibold", STYLE[size], className)}
    >
      {bundleSizeShort[size]}
    </span>
  );
}
