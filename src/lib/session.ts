import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { AUTH_COOKIE, ME_COOKIE, isValidAuthToken } from "./auth-token";

/** Every Server Action must call this: actions are reachable by direct POST. */
export async function requireAuth() {
  const store = await cookies();
  if (!(await isValidAuthToken(store.get(AUTH_COOKIE)?.value))) {
    throw new Error("Nincs bejelentkezve");
  }
}

/** The person picked in "Ki vagy?" on this device, or null. */
export async function getMe() {
  const id = (await cookies()).get(ME_COOKIE)?.value;
  if (!id) return null;
  const [me] = await db.select().from(schema.person).where(eq(schema.person.id, id));
  return me ?? null;
}

/** For pages: the current person, or a redirect to "Ki vagy?". */
export async function requireMe() {
  const me = await getMe();
  if (!me) redirect("/ki-vagy");
  return me;
}

/** Record a change in the change log, attributed to the current device's person. */
export async function logChange(entity: string, entityId: string | null, summary: string) {
  const me = await getMe();
  await db.insert(schema.changeLog).values({ actorId: me?.id ?? null, entity, entityId, summary });
}
