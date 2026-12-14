"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { ActionResult } from "@/components/form";
import { AUTH_MAX_AGE, ME_COOKIE } from "@/lib/auth-token";
import { parseForm, reqText } from "@/lib/form-data";
import { logChange, requireAuth } from "@/lib/session";

async function setMe(id: string) {
  (await cookies()).set(ME_COOKIE, id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: AUTH_MAX_AGE,
    path: "/",
  });
}

export async function pickMe(fd: FormData) {
  await requireAuth();
  const id = String(fd.get("id") ?? "");
  const [p] = await db.select({ id: schema.person.id }).from(schema.person).where(eq(schema.person.id, id));
  if (!p) throw new Error("Ismeretlen személy");
  await setMe(p.id);
  redirect("/");
}

export async function addMe(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  await requireAuth();
  const parsed = parseForm(z.object({ name: reqText("Add meg a neved") }), fd);
  if (!parsed.success) return { error: parsed.error };
  const [p] = await db.insert(schema.person).values({ name: parsed.data.name, role: "member" }).returning();
  await setMe(p.id);
  await logChange("person", p.id, `Új tag: ${p.name}`);
  redirect("/");
}
