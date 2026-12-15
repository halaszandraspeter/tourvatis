import Link from "next/link";
import { cn } from "@/lib/utils";
import { ChevronLeft, Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

export function PageHeader({
  title,
  back,
  newHref,
  newLabel = "Új",
  children,
}: {
  title: string;
  back?: string;
  newHref?: string;
  newLabel?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex items-center gap-2">
      {back && (
        <Link href={back} className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Vissza">
          <ChevronLeft />
        </Link>
      )}
      <h1 className="text-xl font-bold tracking-tight">{title}</h1>
      <div className="ml-auto flex items-center gap-2">
        {children}
        {newHref && (
          <Link href={newHref} className={buttonVariants({ size: "lg" })}>
            <Plus /> {newLabel}
          </Link>
        )}
      </div>
    </div>
  );
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{children}</p>;
}

/** A tappable list row linking to an edit page. */
export function ListRow({
  href,
  title,
  meta,
  right,
  leading,
  className,
}: {
  href: string;
  title: React.ReactNode;
  meta?: React.ReactNode;
  right?: React.ReactNode;
  /** avatar / date tile on the left */
  leading?: React.ReactNode;
  className?: string;
}) {
  return (
    <Link href={href} className={cn("flex items-center gap-3 rounded-xl border px-4 py-3 hover:bg-muted/50", className)}>
      {leading}
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{title}</div>
        {meta && <div className="truncate text-sm text-muted-foreground">{meta}</div>}
      </div>
      {right}
    </Link>
  );
}
