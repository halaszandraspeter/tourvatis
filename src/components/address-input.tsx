"use client";

import { useRef, useState } from "react";
import { MapPin, MapPinOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { AUTOSAVE_EVENT } from "@/components/autosave-form";

type Suggestion = { placeId: string; text: string };

/**
 * Address text + hidden lat/lng (form names: address, lat, lng; with `prefix`: <prefix>Address, <prefix>Lat, <prefix>Lng).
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
  prefix,
  required,
}: {
  /** the address text must be filled in */
  required?: boolean;
  id?: string;
  defaultAddress?: string | null;
  defaultLat?: number | null;
  defaultLng?: number | null;
  googleEnabled: boolean;
  placeholder?: string;
  /** Field-name prefix, for several addresses in one form. */
  prefix?: string;
}) {
  const names = prefix
    ? { address: `${prefix}Address`, lat: `${prefix}Lat`, lng: `${prefix}Lng` }
    : { address: "address", lat: "lat", lng: "lng" };
  const [text, setText] = useState(defaultAddress ?? "");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    defaultLat != null && defaultLng != null ? { lat: defaultLat, lng: defaultLng } : null,
  );
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  /** Keyboard-highlighted suggestion (−1: none). */
  const [active, setActive] = useState(-1);
  const [error, setError] = useState<string | null>(null);
  const token = useRef<string>("");
  const inputRef = useRef<HTMLInputElement>(null);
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
        setActive(-1);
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
    // Let an autosaving form know (after React has written the new hidden values).
    setTimeout(() => inputRef.current?.dispatchEvent(new CustomEvent(AUTOSAVE_EVENT, { bubbles: true })), 0);
  }

  return (
    <div className="relative">
      <div className="relative">
        <Input
          ref={inputRef}
          id={id}
          name={names.address}
          value={text}
          role="combobox"
          aria-expanded={open && suggestions.length > 0}
          aria-autocomplete="list"
          aria-controls={`${id}-list`}
          aria-activedescendant={active >= 0 ? `${id}-opt-${active}` : undefined}
          onKeyDown={(e) => {
            const visible = open && suggestions.length > 0;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              if (!suggestions.length) return;
              e.preventDefault();
              if (!visible) {
                setOpen(true);
                setActive(e.key === "ArrowDown" ? 0 : suggestions.length - 1);
                return;
              }
              const step = e.key === "ArrowDown" ? 1 : -1;
              setActive((a) => (a + step + suggestions.length) % suggestions.length);
            } else if (e.key === "Enter" && visible && active >= 0) {
              e.preventDefault(); // pick instead of submitting the form
              pick(suggestions[active]);
            } else if (e.key === "Escape" && visible) {
              e.preventDefault();
              setOpen(false);
            }
          }}
          autoComplete="off"
          placeholder={placeholder}
          required={required}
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
      <input type="hidden" name={names.lat} value={coords?.lat ?? ""} />
      <input type="hidden" name={names.lng} value={coords?.lng ?? ""} />
      {open && suggestions.length > 0 && (
        <ul id={`${id}-list`} role="listbox" className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border bg-popover text-sm shadow-md">
          {suggestions.map((s, i) => (
            <li key={s.placeId} id={`${id}-opt-${i}`} role="option" aria-selected={i === active}>
              <button
                type="button"
                tabIndex={-1}
                className={cn("w-full px-3 py-2 text-left hover:bg-muted", i === active && "bg-muted")}
                onMouseEnter={() => setActive(i)}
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
