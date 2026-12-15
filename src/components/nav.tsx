"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Car, Home, Menu, Package } from "lucide-react";
import { cn } from "@/lib/utils";

export const NAV = [
  { href: "/", label: "Napom" },
  { href: "/esemenyek", label: "Események" },
  { href: "/cuccok", label: "Cuccok" },
  { href: "/autok", label: "Autók" },
  { href: "/emberek", label: "Emberek" },
  { href: "/sablonok", label: "Sablonok" },
  { href: "/helyszinek", label: "Helyszínek" },
  { href: "/naplo", label: "Napló" },
  { href: "/beallitasok", label: "Beállítások" },
];

const MOBILE = [
  { href: "/", label: "Napom", icon: Home },
  { href: "/esemenyek", label: "Események", icon: CalendarDays },
  { href: "/cuccok", label: "Cuccok", icon: Package },
  { href: "/autok", label: "Autók", icon: Car },
  { href: "/tobb", label: "Több", icon: Menu },
];

const MORE = ["/emberek", "/sablonok", "/helyszinek", "/naplo", "/beallitasok", "/tobb"];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/tobb") return MORE.some((m) => pathname.startsWith(m));
  return pathname.startsWith(href);
}

export function DesktopNav() {
  const pathname = usePathname();
  return (
    <nav className="hidden gap-1 md:flex">
      {NAV.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          className={cn(
            "rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground",
            isActive(pathname, n.href) && "bg-primary/10 font-medium text-primary hover:bg-primary/15 hover:text-primary",
          )}
        >
          {n.label}
        </Link>
      ))}
    </nav>
  );
}

export function MobileNav() {
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      {MOBILE.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={isActive(pathname, href) ? "page" : undefined}
          className={cn(
            "flex flex-col items-center gap-0.5 py-1.5 text-[11px] text-muted-foreground",
            isActive(pathname, href) && "font-medium text-primary",
          )}
        >
          <span className={cn("flex h-7 w-12 items-center justify-center rounded-full", isActive(pathname, href) && "bg-primary/10")}>
            <Icon className="size-5" />
          </span>
          {label}
        </Link>
      ))}
    </nav>
  );
}
