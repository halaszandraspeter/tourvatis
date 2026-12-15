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
}: {
  icon: LucideIcon;
  color: AccentKey;
  children: React.ReactNode;
  className?: string;
  as?: "h2" | "h3";
}) {
  const a = ACCENTS[color];
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-md", a.soft, a.text)} aria-hidden>
        <Icon className="size-4" />
      </span>
      <Tag className="font-semibold">{children}</Tag>
    </div>
  );
}
