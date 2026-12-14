import Link from "next/link";
import { ParkingCircle } from "lucide-react";
import { mapsLink } from "@/lib/google";

/** Parking at the event: its own address (map link) and notes, falling back to the venue's notes. */
export function ParkingInfo({
  event,
  venue,
}: {
  event: { parkingAddress: string | null; parkingLat: number | null; parkingLng: number | null; parkingNotes: string | null };
  venue: { parkingNotes: string | null } | null;
}) {
  const notes = event.parkingNotes ?? venue?.parkingNotes ?? null;
  if (!event.parkingAddress && !notes) return null;
  return (
    <div className="flex gap-2" data-testid="parking">
      <ParkingCircle className="mt-0.5 size-4 shrink-0" />
      <div>
        <span className="font-medium">Parkolás:</span>{" "}
        {event.parkingAddress && (
          <Link
            href={mapsLink({ address: event.parkingAddress, lat: event.parkingLat, lng: event.parkingLng })}
            target="_blank"
            className="underline underline-offset-2"
          >
            {event.parkingAddress}
          </Link>
        )}
        {notes && <div className="whitespace-pre-line text-muted-foreground">{notes}</div>}
      </div>
    </div>
  );
}
