import { ACCENTS, accentLabel, type AccentKey } from "@/lib/colors";
import { cn } from "@/lib/utils";

/** Colour choice as tappable circles (radio buttons), plus "automatic". */
export function ColorPicker({ name, value }: { name: string; value: string | null | undefined }) {
  const keys = Object.keys(accentLabel) as Exclude<AccentKey, "slate">[];
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup">
      <label className="flex h-10 cursor-pointer items-center rounded-full border px-3 text-sm has-checked:border-primary has-checked:ring-2 has-checked:ring-primary/40">
        <input type="radio" name={name} value="" defaultChecked={!value} className="sr-only" />
        Automatikus
      </label>
      {keys.map((k) => (
        <label
          key={k}
          title={accentLabel[k]}
          className="flex size-10 cursor-pointer items-center justify-center rounded-full ring-offset-2 ring-offset-background has-checked:ring-2 has-checked:ring-foreground"
        >
          <input type="radio" name={name} value={k} defaultChecked={value === k} className="sr-only" aria-label={accentLabel[k]} />
          <span className={cn("size-8 rounded-full", ACCENTS[k].dot)} />
        </label>
      ))}
    </div>
  );
}
