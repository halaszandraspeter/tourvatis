"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { navigateFromMenu, useMenu } from "@/components/menus";
import { createPortal } from "react-dom";
import { Pencil, Repeat } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { cn } from "@/lib/utils";

/**
 * The current person at the top right: picture with the name below. Tapping it drops down a
 * column of labelled round icons (like "Több", but downwards): edit my details, switch person.
 */
export function MeMenu({ me }: { me: { id: string; name: string; pictureId: string | null; color: string | null } }) {
  const { open, toggle, close } = useMenu("me");
  const router = useRouter();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  const items = [
    { href: `/emberek/${me.id}`, label: "Adataim szerkesztése", icon: Pencil, testId: "me-edit" },
    { href: "/ki-vagy", label: "Váltás másik emberre", icon: Repeat, testId: "me-switch" },
  ];
  return (
    // On phones, my picture lines up with the "Több" tab below (centre 10% from the right edge;
    // the header has 1rem padding and the picture is 36px wide).
    <div className="relative ml-auto mr-[calc(10vw-2.125rem)] md:mr-0">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls="me-menu"
        className="relative flex items-center justify-center rounded-full"
        data-testid="me"
      >
        <Avatar name={me.name} seed={me.id} pictureId={me.pictureId} color={me.color} size="md" className={cn(open && "ring-2 ring-primary ring-offset-2 ring-offset-background")} />
        {/* Hangs below the picture, so the picture itself stays centred in the header. */}
        <span className="absolute top-full left-1/2 mt-0.5 max-w-20 -translate-x-1/2 truncate text-xs font-medium whitespace-nowrap">{me.name}</span>
      </button>
      {/* Rendered on <body>: the header's blur would otherwise trap a fixed overlay inside it. */}
      {open && createPortal(<div className="fixed inset-0 top-[calc(5rem+env(safe-area-inset-top))] z-20 bg-black/40" onClick={() => close()} aria-hidden data-testid="me-backdrop" />, document.body)}
      <div
        id="me-menu"
        data-testid="me-menu"
        aria-hidden={!open}
        className={cn(
          // Round icons (48px) centred under the 36px picture.
          "absolute top-full -right-1.5 z-40 mt-7 flex flex-col items-end gap-2.5 transition-all duration-200",
          open ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-4 opacity-0",
        )}
      >
        {items.map(({ href, label, icon: Icon, testId }) => (
          <Link key={href} href={href} tabIndex={open ? 0 : -1} onClick={(e) => {
              e.preventDefault();
              navigateFromMenu(href, router);
            }}
            className="flex items-center gap-3"
            data-testid={testId}
          >
            <span className="rounded-lg bg-card px-2.5 py-1 text-sm font-medium whitespace-nowrap shadow-md">{label}</span>
            <span className="flex size-12 items-center justify-center rounded-full border bg-card shadow-lg">
              <Icon className="size-5" aria-hidden />
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
