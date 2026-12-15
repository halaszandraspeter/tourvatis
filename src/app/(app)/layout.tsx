import Link from "next/link";
import { DesktopNav, MobileNav } from "@/components/nav";
import { requireMe } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-12 max-w-5xl items-center gap-4 px-4">
          <Link href="/" className="flex items-center gap-1.5 font-bold tracking-tight">
            <span className="flex size-6 items-center justify-center rounded-md bg-gradient-to-br from-indigo-600 to-fuchsia-600 text-xs text-white" aria-hidden>
              T
            </span>
            Tourvatis
          </Link>
          <DesktopNav />
          <Link href="/ki-vagy" className="ml-auto text-sm text-muted-foreground hover:text-foreground">
            {me.name} <span className="underline underline-offset-2">váltás</span>
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-4 pb-24 md:pb-10">{children}</main>
      <MobileNav />
    </>
  );
}
