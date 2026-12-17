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
  /** lg: the event page's main sections (Menetrend, Emberek, Szükséges cuccok) */
  size?: "md" | "lg";
}) {
  const a = ACCENTS[color];
  return (
    <div className={cn("flex min-w-0 items-center", size === "lg" ? "gap-2 sm:gap-2.5" : "gap-2", className)}>
      <span className={cn("flex shrink-0 items-center justify-center", size === "lg" ? "size-9 rounded-lg" : "size-7 rounded-md", a.soft, a.text)} aria-hidden>
        <Icon className={size === "lg" ? "size-5" : "size-4"} />
      </span>
      <Tag className={cn("truncate font-semibold", size === "lg" && "text-xl")}>{children}</Tag>
    </div>
  );
}
