import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { MORE } from "@/components/nav";

const META: Record<string, string> = {
  "/helyszinek": "Cím, parkolás, kapcsolattartó",
  "/sablonok": "A koncertnap lépései, cucc-készletek",
  "/naplo": "Ki mit változtatott",
  "/beallitasok": "Próbaterem, ráhagyások",
};

/** Kept for old links; the phone menu opens these as icons above the "Több" tab. */
export default function MorePage() {
  return (
    <>
      <PageHeader title="Több" />
      <div className="flex flex-col gap-2">
        {MORE.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 hover:bg-muted/50">
            <Icon className="size-5 text-primary" aria-hidden />
            <span className="flex flex-col">
              <span className="font-medium">{label}</span>
              <span className="text-sm text-muted-foreground">{META[href]}</span>
            </span>
          </Link>
        ))}
      </div>
    </>
  );
}
