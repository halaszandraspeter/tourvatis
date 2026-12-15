import { dateParts, formatDayLong } from "@/lib/time";
import { cn } from "@/lib/utils";

/** Small calendar tile for event lists. */
export function DateTile({ date, muted }: { date: Date; muted?: boolean }) {
  const p = dateParts(date);
  return (
    <span
      className={cn(
        "flex w-12 shrink-0 flex-col items-center overflow-hidden rounded-lg border text-center leading-tight",
        muted ? "border-slate-200 dark:border-slate-700" : "border-violet-200 dark:border-violet-900",
      )}
      title={formatDayLong(date)}
    >
      <span className={cn("w-full py-0.5 text-[10px] font-semibold uppercase", muted ? "bg-slate-500 text-white" : "bg-violet-600 text-white")}>{p.month}</span>
      <span className="text-lg font-bold tabular-nums">{p.day}</span>
      <span className="pb-0.5 text-[10px] text-muted-foreground">{p.weekday}</span>
    </span>
  );
}
