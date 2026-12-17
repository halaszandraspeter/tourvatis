import Link from "next/link";
import { ArrowRight, ExternalLink, MapPin, Phone } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { mapsLink } from "@/lib/google";
import { cn } from "@/lib/utils";

const BIG = cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12 min-w-0 justify-start gap-2.5 px-3 text-base");

/**
 * Térkép / Hívás (/ Részletek) for a venue: big tap targets (48 px), an icon and a word you can
 * read, and names that say exactly what happens (opens Google Maps in a new tab, calls whom).
 */
export function VenueActions({
  venue,
  detailsHref,
}: {
  venue: { name: string; address: string | null; lat?: number | null; lng?: number | null; contactName?: string | null; contactPhone?: string | null };
  /** Napom: a link to the event */
  detailsHref?: string;
}) {
  const who = venue.contactName ?? "Kapcsolattartó";
  return (
    <div className="grid grid-cols-2 gap-2" data-testid="venue-actions">
      {/* Hívás first: Térkép (used more) sits on the right, nearer the thumb. */}
      {venue.contactPhone && (
        <a href={`tel:${venue.contactPhone.replace(/[^\d+]/g, "")}`} className={cn(BIG, "h-auto min-h-12 py-1.5")} aria-label={`${who} hívása: ${venue.contactPhone}`}>
          <Phone className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
          <span className="flex min-w-0 flex-col leading-tight">
            <span>Hívás</span>
            <span className="truncate text-xs font-normal text-muted-foreground">{who}</span>
          </span>
        </a>
      )}
      {venue.address && (
        <a href={mapsLink(venue)} target="_blank" rel="noopener noreferrer" className={BIG} aria-label={`${venue.name} megnyitása a Google Térképen (új lapon)`}>
          <MapPin className="size-5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden />
          <span className="flex-1 truncate">Térkép</span>
          <ExternalLink className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </a>
      )}
      {detailsHref && (
        <Link href={detailsHref} className={cn(BIG, "col-span-2 justify-center")} aria-label="Az esemény részletei">
          Részletek <ArrowRight className="size-5" aria-hidden />
        </Link>
      )}
    </div>
  );
}
