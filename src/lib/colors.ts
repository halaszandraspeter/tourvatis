/**
 * Accent colours used to tell things apart (cars, people, timeline phases). Colour is never the
 * only cue: every coloured thing also has a label or icon. Class names are spelled out in full so
 * Tailwind generates them.
 */
export type Accent = {
  /** solid swatch / dot / bar */
  dot: string;
  /** tinted background */
  soft: string;
  /** border in the same hue */
  border: string;
  /** readable text in that hue (AA on its soft background) */
  text: string;
  /** strong outline (people's avatars), visible on photos too */
  ring: string;
};

export const ACCENTS = {
  red: { dot: "bg-red-500", soft: "bg-red-50 dark:bg-red-950/40", border: "border-red-300 dark:border-red-800", text: "text-red-800 dark:text-red-300" , ring: "border-red-500" },
  orange: { dot: "bg-orange-500", soft: "bg-orange-50 dark:bg-orange-950/40", border: "border-orange-300 dark:border-orange-800", text: "text-orange-800 dark:text-orange-300" , ring: "border-orange-500" },
  amber: { dot: "bg-amber-500", soft: "bg-amber-50 dark:bg-amber-950/40", border: "border-amber-300 dark:border-amber-800", text: "text-amber-800 dark:text-amber-300" , ring: "border-amber-500" },
  lime: { dot: "bg-lime-500", soft: "bg-lime-50 dark:bg-lime-950/40", border: "border-lime-300 dark:border-lime-800", text: "text-lime-800 dark:text-lime-300" , ring: "border-lime-500" },
  emerald: { dot: "bg-emerald-500", soft: "bg-emerald-50 dark:bg-emerald-950/40", border: "border-emerald-300 dark:border-emerald-800", text: "text-emerald-800 dark:text-emerald-300" , ring: "border-emerald-500" },
  teal: { dot: "bg-teal-500", soft: "bg-teal-50 dark:bg-teal-950/40", border: "border-teal-300 dark:border-teal-800", text: "text-teal-800 dark:text-teal-300" , ring: "border-teal-500" },
  sky: { dot: "bg-sky-500", soft: "bg-sky-50 dark:bg-sky-950/40", border: "border-sky-300 dark:border-sky-800", text: "text-sky-800 dark:text-sky-300" , ring: "border-sky-500" },
  blue: { dot: "bg-blue-500", soft: "bg-blue-50 dark:bg-blue-950/40", border: "border-blue-300 dark:border-blue-800", text: "text-blue-800 dark:text-blue-300" , ring: "border-blue-500" },
  indigo: { dot: "bg-indigo-500", soft: "bg-indigo-50 dark:bg-indigo-950/40", border: "border-indigo-300 dark:border-indigo-800", text: "text-indigo-800 dark:text-indigo-300" , ring: "border-indigo-500" },
  violet: { dot: "bg-violet-500", soft: "bg-violet-50 dark:bg-violet-950/40", border: "border-violet-300 dark:border-violet-800", text: "text-violet-800 dark:text-violet-300" , ring: "border-violet-500" },
  fuchsia: { dot: "bg-fuchsia-500", soft: "bg-fuchsia-50 dark:bg-fuchsia-950/40", border: "border-fuchsia-300 dark:border-fuchsia-800", text: "text-fuchsia-800 dark:text-fuchsia-300" , ring: "border-fuchsia-500" },
  rose: { dot: "bg-rose-500", soft: "bg-rose-50 dark:bg-rose-950/40", border: "border-rose-300 dark:border-rose-800", text: "text-rose-800 dark:text-rose-300" , ring: "border-rose-500" },
  slate: { dot: "bg-slate-500", soft: "bg-slate-100 dark:bg-slate-800/50", border: "border-slate-300 dark:border-slate-700", text: "text-slate-700 dark:text-slate-300" , ring: "border-slate-500" },
} satisfies Record<string, Accent>;

export type AccentKey = keyof typeof ACCENTS;

export const accentLabel: Record<Exclude<AccentKey, "slate">, string> = {
  red: "Piros",
  orange: "Narancs",
  amber: "Borostyán",
  lime: "Zöldcitrom",
  emerald: "Smaragd",
  teal: "Kékeszöld",
  sky: "Égkék",
  blue: "Kék",
  indigo: "Indigó",
  violet: "Ibolya",
  fuchsia: "Fukszia",
  rose: "Rózsa",
};

/** Colours handed out automatically, in an order where neighbours differ a lot. */
const AUTO: AccentKey[] = ["sky", "rose", "emerald", "violet", "orange", "teal", "fuchsia", "lime", "indigo", "amber", "blue", "red"];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** A stable colour for an id/name, or the explicitly chosen one. */
export function accentKey(seed: string, chosen?: string | null): AccentKey {
  if (chosen && chosen in ACCENTS) return chosen as AccentKey;
  return AUTO[hash(seed) % AUTO.length];
}

export function accent(seed: string, chosen?: string | null): Accent {
  return ACCENTS[accentKey(seed, chosen)];
}

/**
 * Colours for all cars: their owner's chosen colour first, the rest get the next unused automatic colour in the
 * order the cars were added, so a band's few cars never share a colour by accident.
 */
export function carColors(cars: { id: string; color: string | null; createdAt: Date }[]): Map<string, AccentKey> {
  const out = new Map<string, AccentKey>();
  const used = new Set<AccentKey>();
  for (const c of cars) {
    if (c.color && c.color in ACCENTS) {
      out.set(c.id, c.color as AccentKey);
      used.add(c.color as AccentKey);
    }
  }
  const sorted = [...cars].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  let i = 0;
  for (const c of sorted) {
    if (out.has(c.id)) continue;
    const free = AUTO.filter((k) => !used.has(k));
    const key = free.length ? free[0] : AUTO[i++ % AUTO.length];
    out.set(c.id, key);
    used.add(key);
  }
  return out;
}
