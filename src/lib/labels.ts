export const travelModeLabel = {
  DRIVE: "Autó",
  TRANSIT: "Tömegközlekedés",
  BICYCLE: "Bicikli",
  WALK: "Gyalog",
} as const;

export const roleLabel = {
  member: "Tag",
  crew: "Stáb / vendég",
} as const;

export type TravelMode = keyof typeof travelModeLabel;
export type Role = keyof typeof roleLabel;
export const travelModes = Object.keys(travelModeLabel) as TravelMode[];
export const roles = Object.keys(roleLabel) as Role[];

export const stepKindLabel = {
  meet: "Gyülekező",
  load: "Bepakolás az autókba",
  drive_out: "Utazás a helyszínre",
  load_in: "Behordás, színpadépítés",
  soundcheck: "Hangpróba",
  show: "Koncert",
  load_out: "Bontás, kihordás",
  drive_back: "Utazás vissza",
  unload: "Kipakolás a próbateremben",
  finish: "Vége",
  custom: "Egyéb",
} as const;

export type StepKind = keyof typeof stepKindLabel;
export const stepKinds = Object.keys(stepKindLabel) as StepKind[];

export const endModeLabel = {
  return: "Vissza a próbaterembe",
  continue: "Tovább a következő eseményre (cucc az autókban marad)",
} as const;

export const skipReasonLabel = {
  manual: "kihagyva",
  preload: "előző nap bepakolva",
  continue: "tovább megyünk",
  chained: "a cucc már az autókban",
} as const;

export const startModeLabel = {
  practice_room: "Próbaterem",
  previous_event: "Az előző esemény helyszíne",
  custom: "Egyéni cím (pl. szállás)",
} as const;

/** Default steps for a new template. Drive durations are estimates until computed from the map. */
export const DEFAULT_TEMPLATE_STEPS: { kind: StepKind; label: string; durationMin: number; bufferMin: number }[] = [
  { kind: "meet", label: "Gyülekező", durationMin: 15, bufferMin: 0 },
  { kind: "load", label: "Bepakolás az autókba", durationMin: 30, bufferMin: 0 },
  { kind: "drive_out", label: "Utazás a helyszínre", durationMin: 60, bufferMin: 15 },
  { kind: "load_in", label: "Behordás, színpadépítés", durationMin: 45, bufferMin: 0 },
  { kind: "soundcheck", label: "Hangpróba", durationMin: 45, bufferMin: 0 },
  { kind: "custom", label: "Szabadidő, vacsora", durationMin: 60, bufferMin: 0 },
  { kind: "show", label: "Koncert", durationMin: 60, bufferMin: 0 },
  { kind: "load_out", label: "Bontás, kihordás", durationMin: 45, bufferMin: 0 },
  { kind: "drive_back", label: "Utazás vissza", durationMin: 60, bufferMin: 15 },
  { kind: "unload", label: "Kipakolás a próbateremben", durationMin: 30, bufferMin: 0 },
  { kind: "finish", label: "Vége", durationMin: 0, bufferMin: 0 },
];

/** Seat stop labels per leg (getting in on the way there, getting out on the way back). */
export const stopLabel = {
  out: { none: "Próbateremnél száll be", home: "Otthonról veszik fel", enroute: "Útközben veszik fel" },
  back: { none: "Próbateremnél száll ki", home: "Hazaviszik", enroute: "Útközben teszik ki" },
} as const;

export const bundleSizeLabel = {
  small: "Kicsi",
  medium: "Közepes",
  large: "Nagy",
} as const;
export const bundleSizeShort = { small: "S", medium: "M", large: "L" } as const;
export const bundleSizes = Object.keys(bundleSizeLabel) as (keyof typeof bundleSizeLabel)[];
