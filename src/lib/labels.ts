export const travelModeLabel = {
  DRIVE: "Autó",
  TRANSIT: "Tömegközlekedés",
  BICYCLE: "Bicikli",
  WALK: "Gyalog",
  TWO_WHEELER: "Motor",
} as const;

export const roleLabel = {
  member: "Tag",
  crew: "Stáb / vendég",
} as const;

export type TravelMode = keyof typeof travelModeLabel;
export type Role = keyof typeof roleLabel;
/** The choices (Google Maps routing modes we use). TWO_WHEELER ("Motor") stays labelled only for old data. */
export const travelModes = ["DRIVE", "TRANSIT", "BICYCLE", "WALK"] as const satisfies readonly TravelMode[];
export const roles = Object.keys(roleLabel) as Role[];

export const stepKindLabel = {
  move: "Utazás",
  pack: "Pakolás",
  soundcheck: "Hangpróba",
  show: "Koncert",
  custom: "Egyéb",
} as const;

export type StepKind = keyof typeof stepKindLabel;
export const stepKinds = Object.keys(stepKindLabel) as StepKind[];

export const movePlaceLabel = {
  homes: "Otthonok",
  practice_room: "Próbaterem",
  venue: "Helyszín",
  custom: "Egyéb hely",
} as const;
export type MovePlace = keyof typeof movePlaceLabel;
export const movePlaces = Object.keys(movePlaceLabel) as MovePlace[];

export const moveCargoLabel = {
  people: "Emberek",
  gear: "Cucc",
  both: "Emberek és cucc",
} as const;
export type MoveCargo = keyof typeof moveCargoLabel;
export const moveCargos = Object.keys(moveCargoLabel) as MoveCargo[];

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

export type TemplateStepDef = {
  kind: StepKind;
  label: string;
  durationMin: number;
  bufferMin: number;
  moveFrom?: MovePlace | null;
  moveTo?: MovePlace | null;
  cargo?: MoveCargo | null;
};

/**
 * Default steps for a new template: four moves (getting there, to the venue, back, going home) with
 * packing around them. Travel times of the band's trips are estimates until computed from the map.
 */
export const DEFAULT_TEMPLATE_STEPS: TemplateStepDef[] = [
  { kind: "move", label: "Gyülekezés", durationMin: 10, bufferMin: 0, moveFrom: "homes", moveTo: "practice_room", cargo: "people" },
  { kind: "pack", label: "Pakolás", durationMin: 30, bufferMin: 0 },
  { kind: "move", label: "Utazás a helyszínre", durationMin: 60, bufferMin: 15, moveFrom: "practice_room", moveTo: "venue", cargo: "both" },
  { kind: "pack", label: "Pakolás", durationMin: 45, bufferMin: 0 },
  { kind: "soundcheck", label: "Hangpróba", durationMin: 45, bufferMin: 0 },
  { kind: "custom", label: "Szabadidő", durationMin: 60, bufferMin: 0 },
  { kind: "show", label: "Koncert", durationMin: 60, bufferMin: 0 },
  { kind: "pack", label: "Pakolás", durationMin: 45, bufferMin: 0 },
  { kind: "move", label: "Utazás vissza", durationMin: 60, bufferMin: 15, moveFrom: "venue", moveTo: "practice_room", cargo: "both" },
  { kind: "pack", label: "Pakolás", durationMin: 30, bufferMin: 0 },
  { kind: "move", label: "Hazaindulás", durationMin: 0, bufferMin: 0, moveFrom: "practice_room", moveTo: "homes", cargo: "people" },
];

/** Seat stop options per kind of move. */
export const stopLabel = {
  gather: { home: "Otthonról veszi fel", none: "A sofőrrel indul" },
  band: { none: "Végig utazik", enroute: "Útközben száll be / ki" },
  disperse: { home: "Hazaviszi", none: "A sofőrrel száll ki" },
} as const;

export const bundleSizeLabel = {
  small: "Kicsi",
  medium: "Közepes",
  large: "Nagy",
  xlarge: "Extra nagy",
} as const;
export const bundleSizeShort = { small: "S", medium: "M", large: "L", xlarge: "XL" } as const;
/** How much of a seat each size takes, for hints. */
export const bundleSizeSeats = { small: "¼ ülés", medium: "½ ülés", large: "1 ülés", xlarge: "1½ ülés" } as const;
export const gearKindLabel = { item: "Tárgy", container: "Csomag" } as const;
export const bundleSizes = Object.keys(bundleSizeLabel) as (keyof typeof bundleSizeLabel)[];

/** "Budapest, Fő utca 1, 1011 Magyarország" → "Budapest, Fő utca 1": no postcode, no country. */
export function shortAddress(address: string) {
  const parts = address
    .split(",")
    .map((p) => p.trim())
    .map((p) => p.replace(/^\d{4}\s+/, "").replace(/\s+\d{4}$/, "").trim())
    .filter((p) => p && !/^\d{4}$/.test(p) && !/^(Magyarország|Hungary)$/i.test(p));
  return parts.join(", ");
}

/** Two lines for an address: the city, then street and number (no postcode, no country). */
export function splitAddress(address: string): { city: string; street: string | null } {
  const parts = shortAddress(address).split(", ").filter(Boolean);
  // The part with the house number is the street; without a number, the one after the city.
  const street = parts.find((p) => /\d/.test(p)) ?? (parts.length > 1 ? parts[1] : null);
  const city = parts.find((p) => p !== street) ?? parts[0] ?? address;
  return { city, street: street === city ? null : street };
}
