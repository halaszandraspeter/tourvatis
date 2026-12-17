import type { LucideIcon } from "lucide-react";
import { ACCENTS, type AccentKey } from "@/lib/colors";
import { cn } from "@/lib/utils";

/** A section heading with a small coloured icon tile, so sections are easy to find while scrolling. */
export function SectionTitle({
  icon: Icon,
  color,
  children,
  className,
  as: Tag = "h2",
  size = "md",
}: {
  icon: LucideIcon;
  color: AccentKey;
  children: React.ReactNode;
  className?: string;
  as?: "h2" | "h3";
  /** lg: the event page's main sections (Menetrend, Emberek, Cuccok) */
  size?: "md" | "lg";
}) {
  const a = ACCENTS[color];
  return (
    <div className={cn("flex min-w-0 items-center", size === "lg" ? "gap-2.5 sm:gap-3" : "gap-2", className)}>
      <span className={cn("flex shrink-0 items-center justify-center", size === "lg" ? "size-11 rounded-xl" : "size-7 rounded-md", a.soft, a.text)} aria-hidden>
        <Icon className={size === "lg" ? "size-6" : "size-4"} />
      </span>
      <Tag className={cn("truncate font-semibold", size === "lg" && "text-2xl tracking-tight")}>{children}</Tag>
    </div>
  );
}

/** The event page's main parts (Menetrend, Emberek, Cuccok): clearly apart from each other. */
export const PAGE_SECTION = "mt-12 border-t pt-8";
/** A main part's title row: the title left, its actions (44px buttons) right. */
export const SECTION_HEAD = "mb-4 flex min-h-11 items-center gap-2";
/** One of those actions, square on phones. */
export const HEAD_BUTTON = "h-11 shrink-0 max-sm:w-11 max-sm:min-w-0 max-sm:px-0 [&_svg:not([class*='size-'])]:size-5";
