"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/**
 * The brand row: slides away while scrolling down the page and comes back on any scroll up
 * (or at the top). It lies over the content area, so hiding it moves nothing on the page.
 * The phone's status bar strip stays covered.
 */
export function ScrollHeader({ children }: { children: ReactNode }) {
  // Hidden on this page (a new page starts with it shown).
  const [hiddenOn, setHiddenOn] = useState<string | null>(null);
  const pathname = usePathname();
  const hidden = hiddenOn === pathname;
  useEffect(() => {
    const box = document.querySelector<HTMLElement>("[data-scroller]");
    if (!box) return;
    let last = box.scrollTop;
    const setHidden = (h: boolean) => setHiddenOn(h ? location.pathname : null);
    const onScroll = () => {
      const y = box.scrollTop;
      const d = y - last;
      if (y < 80) setHidden(false);
      else if (d > 6) setHidden(true);
      else if (d < -6) setHidden(false);
      if (Math.abs(d) > 6 || y < 80) last = y;
    };
    box.addEventListener("scroll", onScroll, { passive: true });
    return () => box.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <header
      data-hidden={hidden || undefined}
      className={cn(
        "absolute inset-x-0 top-0 z-30 border-b bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur transition-transform duration-200 ease-out",
        hidden && "translate-y-[calc(-100%+env(safe-area-inset-top))]",
      )}
    >
      {children}
    </header>
  );
}
