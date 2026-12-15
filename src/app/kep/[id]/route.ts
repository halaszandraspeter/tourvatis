import type { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { isUuid } from "@/lib/form-data";

/** Serves a profile picture. The proxy keeps it behind the band password. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/kep/[id]">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return new Response("Not found", { status: 404 });
  const [p] = await db.select().from(schema.picture).where(eq(schema.picture.id, id));
  if (!p) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(p.data, "base64"), {
    headers: {
      "Content-Type": p.mime,
      // A changed picture gets a new id, so this one never changes.
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
