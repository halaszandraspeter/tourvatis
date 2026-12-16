import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";

const DATA_URL = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/;
/** The browser crops and resizes to 512px, so anything near this is not one of ours. */
const MAX_BASE64 = 400_000;

/**
 * Reads the fields posted by <PictureInput>: `picture` (a data URL of the resized image) and
 * `pictureRemove`. Returns the new picture id, null when removed, or undefined when unchanged.
 * The old picture row is deleted when replaced or removed.
 */
export async function savePictureFromForm(fd: FormData, currentId: string | null | undefined): Promise<string | null | undefined> {
  const raw = String(fd.get("picture") ?? "");
  const remove = fd.get("pictureRemove") === "1";
  let next: string | null | undefined;
  if (raw) {
    const m = DATA_URL.exec(raw);
    if (!m || m[2].length > MAX_BASE64) throw new Error("A kép formátuma vagy mérete nem megfelelő.");
    const [row] = await db.insert(schema.picture).values({ mime: m[1], data: m[2] }).returning({ id: schema.picture.id });
    next = row.id;
  } else if (remove) {
    next = null;
  }
  if (next !== undefined && currentId) await db.delete(schema.picture).where(eq(schema.picture.id, currentId));
  return next;
}
