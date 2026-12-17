"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { navigateFromMenu, useCloseMenusThen, useMenu } from "@/components/menus";
import { CalendarDays, Car, History, LayoutList, MapPin, Menu, Package, Settings, Users, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** The main sections; Napom (home) is reached through the brand at the top. */
const MAIN = [
  { href: "/esemenyek", label: "Események", icon: CalendarDays },
  { href: "/cuccok", label: "Cuccok", icon: Package },
  { href: "/autok", label: "Autók", icon: Car },
  { href: "/emberek", label: "Emberek", icon: Users },
];

/** Behind "Több". */
export const MORE = [
  { href: "/helyszinek", label: "Helyszínek", icon: MapPin },
  { href: "/sablonok", label: "Sablonok", icon: LayoutList },
  { href: "/naplo", label: "Napló", icon: History },
  { href: "/beallitasok", label: "Beállítások", icon: Settings },
];

const isActive = (pathname: string, href: string) => pathname.startsWith(href);
const inMore = (pathname: string) => MORE.some((m) => isActive(pathname, m.href)) || pathname.startsWith("/tobb");

export function DesktopNav() {
  const pathname = usePathname();
  return (
    <nav className="hidden gap-1 md:flex">
      {[...MAIN, ...MORE].map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          title={label}
          aria-label={label}
          className={cn(
            "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground",
            isActive(pathname, href) && "bg-primary/10 font-medium text-primary hover:bg-primary/15 hover:text-primary",
          )}
        >
          <Icon className="size-4" aria-hidden />
          {/* Icons only on mid-size screens, so the bar fits. */}
          <span className="hidden lg:inline">{label}</span>
        </Link>
      ))}
    </nav>
  );
}

const TAB = "flex flex-col items-center gap-0.5 py-1.5 text-[11px] text-muted-foreground";

export function MobileNav() {
  const pathname = usePathname();
  const { open, toggle, close } = useMenu("more");
  const router = useRouter();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);
  const moreActive = inMore(pathname);
  const closeMenusThen = useCloseMenusThen();

  return (
    <>
      {/* Below the header, so tapping my picture switches straight to that menu. */}
      {open && <div className="fixed inset-0 top-[calc(5rem+env(safe-area-inset-top))] z-20 bg-black/40 md:hidden" onClick={() => close()} aria-hidden />}
      {/* "Több": a column of icons rising above its tab. */}
      <div
        id="more-menu"
        data-testid="more-menu"
        className={cn(
          // The round icons (48px) are centred on the "Több" tab: the last of five columns, its
          // centre 10% of the width from the right edge.
          "fixed right-[calc(10vw-1.5rem)] bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-40 flex flex-col items-end gap-2.5 transition-all duration-200 md:hidden",
          open ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0",
        )}
        aria-hidden={!open}
      >
        {MORE.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            tabIndex={open ? 0 : -1}
            className="flex items-center gap-3"
            onClick={(e) => {
              e.preventDefault();
              navigateFromMenu(href, router);
            }}
            data-testid={`more-${href.slice(1)}`}
          >
            <span className="rounded-lg bg-card px-2.5 py-1 text-sm font-medium shadow-md">{label}</span>
            <span
              className={cn(
                "flex size-12 items-center justify-center rounded-full border bg-card shadow-lg",
                isActive(pathname, href) && "border-primary bg-primary text-primary-foreground",
              )}
            >
              <Icon className="size-5" aria-hidden />
            </span>
          </Link>
        ))}
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {MAIN.map(({ href, label, icon: Icon }) => {
          const on = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={on ? "page" : undefined}
              className={cn(TAB, on && "font-medium text-primary")}
              onClick={(e) => closeMenusThen(e, href, router)}
            >
              <span className={cn("flex h-7 w-12 items-center justify-center rounded-full", on && "bg-primary/10")}>
                <Icon className="size-5" />
              </span>
              {label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls="more-menu"
          className={cn(TAB, (open || moreActive) && "font-medium text-primary")}
          data-testid="more-tab"
        >
          <span className={cn("flex h-7 w-12 items-center justify-center rounded-full", (open || moreActive) && "bg-primary/10")}>
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </span>
          Több
        </button>
      </nav>
    </>
  );
}
