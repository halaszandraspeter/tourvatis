import Link from "next/link";
import { DesktopNav, MobileNav } from "@/components/nav";
import { requireMe } from "@/lib/session";
import { MeMenu } from "@/components/me-menu";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-20 max-w-5xl items-center gap-4 px-4">
          {/* The brand is the way home (Napom). */}
          <Link href="/" className="flex items-center gap-2.5 text-2xl font-bold tracking-tight" aria-label="Tourvatis – Napom" data-testid="brand">
            <span className="text-4xl leading-none" aria-hidden>
              🍻
            </span>
            Tourvatis
          </Link>
          <DesktopNav />
          <MeMenu me={{ id: me.id, name: me.name, pictureId: me.pictureId, color: me.color }} />
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-4 pb-24 md:pb-10">{children}</main>
      <MobileNav />
    </>
  );
}
