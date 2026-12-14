import { z } from "zod";

/** Empty strings from forms become null. */
export const optText = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .catch(null);

export const reqText = (msg: string) => z.string().trim().min(1, msg);

/** Hidden lat/lng inputs: empty → null. */
export const optNumber = z.preprocess(
  (v) => (v === "" || v == null ? null : Number(v)),
  z.number().finite().nullable(),
);

export const checkbox = z.preprocess((v) => v === "on" || v === "true", z.boolean());

export function formObject(fd: FormData): Record<string, FormDataEntryValue | null> {
  const out: Record<string, FormDataEntryValue | null> = {};
  for (const [k, v] of fd.entries()) out[k] = v;
  return out;
}

/** Parse form data with a schema; returns data or the first error message. */
export function parseForm<T extends z.ZodType>(
  schema: T,
  fd: FormData,
): { success: true; data: z.infer<T> } | { success: false; error: string } {
  const res = schema.safeParse(formObject(fd));
  if (res.success) return { success: true, data: res.data };
  return { success: false, error: res.error.issues[0]?.message ?? "Hibás adat" };
}

/** Fields rendered by <AddressInput />. */
export const addressShape = {
  address: optText,
  lat: optNumber,
  lng: optNumber,
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Guard route params before querying uuid columns (bad input would 500). */
export const isUuid = (v: string) => UUID.test(v);
