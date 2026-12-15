import "server-only";

export const hasGoogleKey = () => Boolean(process.env.GOOGLE_MAPS_API_KEY);

function key(): string {
  const k = process.env.GOOGLE_MAPS_API_KEY;
  if (!k) throw new Error("GOOGLE_MAPS_API_KEY is not set");
  return k;
}

/** Error carrying Google's own message (e.g. "Places API (New) has not been used in project …"). */
export class GoogleApiError extends Error {}

async function fail(what: string, res: Response): Promise<never> {
  const body = await res.text();
  let msg = body.slice(0, 300);
  try {
    const j = JSON.parse(body) as { error?: { status?: string; message?: string } };
    if (j.error) msg = `${j.error.status ?? res.status}: ${j.error.message ?? ""}`;
  } catch {
    /* not JSON */
  }
  throw new GoogleApiError(`${what} (${res.status}) – ${msg}`);
}

export type PlaceSuggestion = { placeId: string; text: string };

/** Places API (New) autocomplete, biased to Hungary. */
export async function autocomplete(input: string, sessionToken?: string): Promise<PlaceSuggestion[]> {
  const res = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
    signal: AbortSignal.timeout(8_000),
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key() },
    body: JSON.stringify({
      input,
      languageCode: "hu",
      includedRegionCodes: ["hu"],
      ...(sessionToken ? { sessionToken } : {}),
    }),
  });
  if (!res.ok) await fail("Places autocomplete", res);
  const json = (await res.json()) as {
    suggestions?: { placePrediction?: { placeId: string; text: { text: string } } }[];
  };
  return (json.suggestions ?? [])
    .map((s) => s.placePrediction)
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .map((p) => ({ placeId: p.placeId, text: p.text.text }));
}

export type PlaceDetails = { address: string; lat: number; lng: number };

export async function placeDetails(placeId: string, sessionToken?: string): Promise<PlaceDetails> {
  const url = new URL(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`);
  url.searchParams.set("languageCode", "hu");
  if (sessionToken) url.searchParams.set("sessionToken", sessionToken);
  const res = await fetch(url, {
    signal: AbortSignal.timeout(8_000),
    headers: { "X-Goog-Api-Key": key(), "X-Goog-FieldMask": "formattedAddress,location" },
  });
  if (!res.ok) await fail("Place details", res);
  const json = (await res.json()) as {
    formattedAddress: string;
    location: { latitude: number; longitude: number };
  };
  return { address: json.formattedAddress, lat: json.location.latitude, lng: json.location.longitude };
}

/** Link that opens the location in Google Maps (and the Maps app on phones). */
export function mapsLink(p: { address?: string | null; lat?: number | null; lng?: number | null }) {
  const q = p.lat != null && p.lng != null ? `${p.lat},${p.lng}` : (p.address ?? "");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}
