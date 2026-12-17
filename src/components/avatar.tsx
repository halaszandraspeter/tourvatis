import { Briefcase, Car, Package } from "lucide-react";
import { accent, type AccentKey, ACCENTS } from "@/lib/colors";
import { cn } from "@/lib/utils";

const SIZES = { xs: "size-5 text-[9px]", sm: "size-7 text-[11px]", md: "size-9 text-xs", card: "size-12 text-sm", lg: "size-16 text-lg", xl: "size-24 text-2xl" } as const;
const ICON = { xs: "size-3", sm: "size-4", md: "size-5", card: "size-6", lg: "size-8", xl: "size-12" } as const;

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Profile picture of a person, car or bundle. Without a picture: initials (people) or an icon
 * on a colour of its own, so things are still easy to tell apart.
 */
export function Avatar({
  pictureId,
  name,
  kind = "person",
  seed,
  color,
  size = "sm",
  className,
}: {
  pictureId?: string | null;
  name: string;
  /** bundle: a single item of gear; container: a case or bag holding items */
  kind?: "person" | "car" | "bundle" | "container";
  /** colour seed (defaults to the name) */
  seed?: string;
  color?: AccentKey | string | null;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const base = cn("inline-flex shrink-0 items-center justify-center overflow-hidden font-semibold", kind === "person" ? "rounded-full" : "rounded-md", SIZES[size], className);
  const a = color && color in ACCENTS ? ACCENTS[color as AccentKey] : kind === "bundle" || kind === "container" ? ACCENTS.amber : accent(seed ?? name);
  // People keep their colour as an outline, with or without a photo.
  const outline = kind === "person" ? cn("border-2", a.ring) : cn("border", a.border);
  if (pictureId) {
    // eslint-disable-next-line @next/next/no-img-element -- small authenticated images, served from our own route
    return <img src={`/kep/${pictureId}`} alt="" loading="lazy" className={cn(base, "object-cover", kind === "person" && outline)} />;
  }
  return (
    <span className={cn(base, a.soft, a.text, outline)} aria-hidden>
      {kind === "person" ? initials(name) : kind === "car" ? <Car className={ICON[size]} /> : kind === "container" ? <Briefcase className={ICON[size]} /> : <Package className={ICON[size]} />}
    </span>
  );
}
