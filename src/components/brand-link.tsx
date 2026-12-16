"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCloseMenusThen } from "@/components/menus";

/** 🍻 Tourvatis: the way home (Napom). Closes an open menu first. */
export function BrandLink() {
  const router = useRouter();
  const closeMenusThen = useCloseMenusThen();
  return (
    <Link
      href="/"
      className="flex items-center gap-2.5 text-2xl font-bold tracking-tight"
      aria-label="Tourvatis – Napom"
      data-testid="brand"
      onClick={(e) => closeMenusThen(e, () => router.push("/"))}
    >
      <span className="text-4xl leading-none" aria-hidden>
        🍻
      </span>
      Tourvatis
    </Link>
  );
}
