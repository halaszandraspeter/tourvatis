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
