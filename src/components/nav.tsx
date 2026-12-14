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
            isActive(pathname, n.href) && "bg-muted font-medium text-foreground",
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
          className={cn(
            "flex flex-col items-center gap-0.5 py-2 text-[11px] text-muted-foreground",
            isActive(pathname, href) && "text-foreground font-medium",
          )}
        >
          <Icon className="size-5" />
          {label}
        </Link>
      ))}
    </nav>
  );
}
