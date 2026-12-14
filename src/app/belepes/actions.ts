"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/components/form";
import { AUTH_COOKIE, AUTH_MAX_AGE, createAuthToken } from "@/lib/auth-token";

export async function login(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const expected = process.env.SITE_PASSWORD;
  if (!expected) return { error: "Nincs beállítva jelszó (SITE_PASSWORD)." };
  if (String(fd.get("password") ?? "") !== expected) return { error: "Hibás jelszó." };

  (await cookies()).set(AUTH_COOKIE, await createAuthToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: AUTH_MAX_AGE,
    path: "/",
  });

  const next = String(fd.get("next") ?? "");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logout() {
  const store = await cookies();
  store.delete(AUTH_COOKIE);
  redirect("/belepes");
}
