import { ACCENTS, type AccentKey } from "@/lib/colors";
import { cn } from "@/lib/utils";

/**
 * A car's room at a glance: one full circle per seat (in the car's colour), then the boot in
 * amber, where half a seat's worth is a half-filled circle.
 */
export function SeatDots({ seats, trunk, color, className }: { seats: number; trunk: number; color: AccentKey; className?: string }) {
  const boot = Array.from({ length: Math.ceil(trunk) }, (_, i) => Math.min(1, trunk - i));
  const label = `${seats} ülés, csomagtartó ${trunk.toLocaleString("hu-HU")} ülésnyi`;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1", className)} role="img" aria-label={label} title={label} data-testid="seat-dots">
      {Array.from({ length: seats }, (_, i) => (
        <span key={`s${i}`} className={cn("size-3 rounded-full", ACCENTS[color].dot)} data-seat />
      ))}
      {boot.length > 0 && <span className="mx-0.5 h-3 w-px bg-border" />}
      {boot.map((part, i) => (
        <span
          key={`t${i}`}
          className="size-3 rounded-full border border-amber-500"
          style={{ background: part < 1 ? "linear-gradient(90deg, var(--color-amber-500) 50%, transparent 50%)" : "var(--color-amber-500)" }}
          data-trunk={part}
        />
      ))}
    </span>
  );
}
