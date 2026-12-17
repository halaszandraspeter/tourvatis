import { DesktopNav, MobileNav } from "@/components/nav";
import { requireMe } from "@/lib/session";
import { MeMenu } from "@/components/me-menu";
import { BrandLink } from "@/components/brand-link";
import { ScrollHeader } from "@/components/scroll-header";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  return (
    // The page itself never scrolls (only the content area under the header does), so a phone
    // browser never collapses its address / gesture bar mid-scroll and the fixed tab bar never
    // jumps or grows a black strip.
    <div className="app-shell relative flex h-dvh flex-col overflow-hidden">
      <ScrollHeader>
        <div className="mx-auto flex h-20 max-w-5xl items-center gap-4 px-4">
          <BrandLink />
          <DesktopNav />
          <MeMenu me={{ id: me.id, name: me.name, pictureId: me.pictureId, color: me.color }} />
        </div>
      </ScrollHeader>
      <div data-scroller className="relative min-h-0 flex-1 scroll-pt-[calc(6rem+1px+env(safe-area-inset-top))] overflow-y-auto overscroll-y-contain">
        <main className="mx-auto w-full max-w-5xl px-4 pt-[calc(6rem+1px+env(safe-area-inset-top))] pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-10">{children}</main>
      </div>
      <MobileNav />
    </div>
  );
}
