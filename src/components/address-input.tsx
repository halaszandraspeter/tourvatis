"use client";

import { useRef, useState } from "react";
import { MapPin, MapPinOff } from "lucide-react";
import { Input } from "@/components/ui/input";

type Suggestion = { placeId: string; text: string };

/**
 * Address text + hidden lat/lng (form names: address, lat, lng).
 * With Google enabled, typing shows Places suggestions; picking one fills coordinates.
 * Editing the text by hand afterwards clears the coordinates.
 */
export function AddressInput({
  id = "address",
  defaultAddress,
  defaultLat,
  defaultLng,
  googleEnabled,
  placeholder = "Cím",
}: {
  id?: string;
  defaultAddress?: string | null;
  defaultLat?: number | null;
  defaultLng?: number | null;
  googleEnabled: boolean;
  placeholder?: string;
}) {
  const [text, setText] = useState(defaultAddress ?? "");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    defaultLat != null && defaultLng != null ? { lat: defaultLat, lng: defaultLng } : null,
  );
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const token = useRef<string>("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const ctrl = useRef<AbortController>(undefined);

  function search(q: string) {
    clearTimeout(timer.current);
    ctrl.current?.abort();
    if (!googleEnabled || q.trim().length < 3) {
      setSuggestions([]);
      return;
    }
    timer.current = setTimeout(async () => {
      ctrl.current = new AbortController();
      token.current ||= crypto.randomUUID();
      try {
        const res = await fetch(
          `/api/places/autocomplete?q=${encodeURIComponent(q)}&token=${token.current}`,
          { signal: ctrl.current.signal },
        );
        const json = (await res.json()) as { suggestions: Suggestion[]; error?: string };
        setError(json.error ?? null);
        setSuggestions(json.suggestions);
        setOpen(true);
      } catch {
        /* aborted or offline */
      }
    }, 300);
  }

  async function pick(s: Suggestion) {
    setOpen(false);
    setSuggestions([]);
    setText(s.text);
    const res = await fetch(`/api/places/details?id=${encodeURIComponent(s.placeId)}&token=${token.current}`);
    token.current = ""; // a billing session ends with the details call
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      setError(j.error ?? "A cím koordinátái nem kérhetők le");
      return;
    }
    setError(null);
    const d = (await res.json()) as { address: string; lat: number; lng: number };
    setText(d.address);
    setCoords({ lat: d.lat, lng: d.lng });
  }

  return (
    <div className="relative">
      <div className="relative">
        <Input
          id={id}
          name="address"
          value={text}
          autoComplete="off"
          placeholder={placeholder}
          className="pr-8"
          onChange={(e) => {
            setText(e.target.value);
            setCoords(null);
            search(e.target.value);
          }}
          onFocus={() => suggestions.length && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
        />
        <span
          className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground"
          title={coords ? "Koordináta megvan" : "Nincs koordináta – válassz a javaslatokból"}
        >
          {coords ? <MapPin className="size-4 text-emerald-600" /> : <MapPinOff className="size-4" />}
        </span>
      </div>
      <input type="hidden" name="lat" value={coords?.lat ?? ""} />
      <input type="hidden" name="lng" value={coords?.lng ?? ""} />
      {open && suggestions.length > 0 && (
        <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border bg-popover text-sm shadow-md">
          {suggestions.map((s) => (
            <li key={s.placeId}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-muted"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(s)}
              >
                {s.text}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="mt-1 text-xs break-words text-destructive">Google hiba: {error}</p>}
      {!googleEnabled && (
        <p className="mt-1 text-xs text-muted-foreground">
          Címkeresés kikapcsolva (nincs Google API kulcs) – a menetidő-számításhoz később kell koordináta.
        </p>
      )}
    </div>
  );
}
