import { DesktopNav, MobileNav } from "@/components/nav";
import { requireMe } from "@/lib/session";
import { MeMenu } from "@/components/me-menu";
import { BrandLink } from "@/components/brand-link";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-20 max-w-5xl items-center gap-4 px-4">
          <BrandLink />
          <DesktopNav />
          <MeMenu me={{ id: me.id, name: me.name, pictureId: me.pictureId, color: me.color }} />
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-10">{children}</main>
      <MobileNav />
    </>
  );
}
