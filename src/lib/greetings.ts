/**
 * Napom's greeting: some band members get a new one-line joke on every visit instead of
 * "Szia, …!". Keep each one short enough for one line on a phone (see greetings.test.ts).
 */
export const JOKES: Record<string, string[]> = {
  // Bálint: drums, finance (very short ones)
  bálint: [
    "Dobos kopog: egyre gyorsabban.",
    "Négy negyed, nulla adósság.",
    "Tőzsdekrach? Csak a crash cin.",
    "Infláció? A cin is drágult.",
    "Bálint diktál: 120 BPM.",
    "Kamatos kamat: hangosabb dob.",
    "Lábgép: a legjobb befektetés.",
    "Fix kamat, fix tempó.",
    "Pergő: a hét legjobb hozama.",
    "Hozam: 4/4. Kockázat: a basszer.",
  ],
  // Andor: forestry, engineering
  andor: [
    "Erdész nem téved, csak ritkít.",
    "Mérnök: a pohár kétszer túl nagy.",
    "Mérnöki becslés: pi = 3.",
    "Mérj kétszer, vágj egyszer. Fát is.",
    "A fának is van ága-baja, Andor.",
    "Működik? Akkor ne nyúlj hozzá.",
    "Tűréshatáron belül: tökéletes.",
    "Erdész a fától is látja az erdőt.",
    "Nem késés, csak határidő-csúszás.",
    "Fakopáncs: az erdő dobosa.",
  ],
  // Matyi: software development
  matyi: [
    "Nálam működik. – Matyi",
    "Egy bug javítva, három született.",
    "Péntek délután nem deployolunk!",
    "Ez nem bug, hanem feature.",
    "git push --force: bátor nap ma.",
    "A tesztek zöldek. Gyanús.",
    "Kódkomment: // bocsi.",
    "Két nehéz dolog: cache és nevek.",
    "Izzócsere? Az hardveres hiba.",
    "Nulla hiba? Akkor le se futott.",
  ],
  // Ádám: bass, electrical engineering
  ádám: [
    "Rövidzárlat? Nem, rövid basszusszóló.",
    "Fázis vagy nulla? Kipróbálom… fázis.",
    "Négy húr pont elég, Ádám.",
    "A basszer gyökérhangon is jól elvan.",
    "Basszusszóló? Ideje egy sörnek.",
    "Ellenállás a sörrel szemben: 0 Ω.",
    "Ádám földel: a színpadot és a dobost.",
    "Váltóáram? Én csak E és A közt váltok.",
    "A basszer is zenész. Állítólag.",
    "Áram és basszus: a gyomrodban érzed.",
  ],
};

const ALIASES: Record<string, string> = { mátyás: "matyi" };

/** The jokes for someone, by their first name (none: the usual greeting). */
export function jokesFor(name: string): string[] {
  const first = name.trim().split(/\s+/)[0]?.toLocaleLowerCase("hu").replace(/[^\p{L}]/gu, "") ?? "";
  return JOKES[ALIASES[first] ?? first] ?? [];
}

/** A joke for this visit, or null for "Szia, …!". `r` in [0, 1). */
export function greetingJoke(name: string, r: number): string | null {
  const list = jokesFor(name);
  return list.length ? list[Math.floor(r * list.length)] : null;
}

/** A new joke on every visit (server-side, per request). */
export function visitGreeting(name: string): string | null {
  return greetingJoke(name, Math.random());
}
