import Link from "next/link";
import { asc, desc } from "drizzle-orm";
import { Map as MapIcon, MapPin, Phone } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { db, schema } from "@/db";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageHeader } from "@/components/page-header";
import { mapsLink } from "@/lib/google";
import { roleLabel, splitAddress } from "@/lib/labels";
import { cn } from "@/lib/utils";

const ACTION =
  "flex h-12 flex-1 items-center justify-center gap-2 text-sm font-medium transition-colors hover:bg-muted active:bg-muted";

export default async function PeoplePage() {
  const people = await db
    .select()
    .from(schema.person)
    .orderBy(desc(schema.person.active), asc(schema.person.role), asc(schema.person.name));

  return (
    <>
      <PageHeader title="Emberek" newHref="/emberek/uj" />
      {people.length === 0 ? (
        <EmptyState>Még nincs senki.</EmptyState>
      ) : (
        <div className="flex flex-col gap-3">
          {people.map((p) => {
            const addr = p.address ? splitAddress(p.address) : null;
            return (
              <div key={p.id} data-person={p.name} className={cn("overflow-hidden rounded-xl border bg-card shadow-sm dark:border-white/10", !p.active && "opacity-70")}>
                <Link href={`/emberek/${p.id}`} className="flex items-center gap-3 px-3 py-3 hover:bg-muted/40">
                  <Avatar name={p.name} seed={p.id} pictureId={p.pictureId} color={p.color} size="lg" className={p.active ? "" : "grayscale"} />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex items-start gap-2">
                      <span className={cn("min-w-0 flex-1 truncate text-base font-semibold", !p.active && "text-muted-foreground line-through")}>{p.name}</span>
                      <Badge variant={p.role === "member" ? "default" : "secondary"} className="shrink-0">
                        {roleLabel[p.role]}
                      </Badge>
                    </span>
                    <span className="flex items-start gap-1.5 text-sm text-muted-foreground">
                      <MapPin className={cn("mt-0.5 size-3.5 shrink-0", p.lat != null && "text-emerald-600")} aria-hidden />
                      {addr ? (
                        <span className="flex min-w-0 flex-col" data-testid="person-address">
                          <span className="truncate">{addr.city}</span>
                          {addr.street && <span className="truncate">{addr.street}</span>}
                        </span>
                      ) : (
                        <span>nincs lakcím</span>
                      )}
                    </span>
                  </div>
                </Link>
                {(p.address || p.phone) && (
                  <div className="flex divide-x border-t">
                    {p.address && (
                      <a href={mapsLink(p)} target="_blank" rel="noreferrer" className={cn(ACTION, "text-sky-700 dark:text-sky-300")} data-testid="person-map">
                        <MapIcon className="size-4" aria-hidden /> Térkép
                      </a>
                    )}
                    {p.phone && (
                      <a href={`tel:${p.phone}`} className={cn(ACTION, "text-emerald-700 dark:text-emerald-300")} data-testid="person-call">
                        <Phone className="size-4" aria-hidden /> Hívás
                      </a>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
