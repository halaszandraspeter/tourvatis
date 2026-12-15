import { format } from "date-fns";
import { hu } from "date-fns/locale";
import { TZDate } from "@date-fns/tz";

export const TZ = "Europe/Budapest";

const local = (d: Date) => new TZDate(d, TZ);

export function formatDateTime(d: Date) {
  return format(local(d), "yyyy. MMM d. HH:mm", { locale: hu });
}

export function formatTime(d: Date) {
  return format(local(d), "HH:mm");
}

/** "december 20., szombat" */
export function formatDayLong(d: Date) {
  return format(local(d), "MMMM d., EEEE", { locale: hu });
}

/** "12. 20. szo" */
export function formatDayShort(d: Date) {
  return format(local(d), "MM. dd. EEEEEE", { locale: hu });
}

export function sameLocalDay(a: Date, b: Date) {
  return format(local(a), "yyyy-MM-dd") === format(local(b), "yyyy-MM-dd");
}

/** Value for <input type="datetime-local">, in Budapest time. */
export function toLocalInput(d: Date | null | undefined) {
  return d ? format(local(d), "yyyy-MM-dd'T'HH:mm") : "";
}

/** Parse "2026-12-20T20:00" (or date + "20:00") as Budapest wall-clock time. */
export function parseLocalDateTime(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  const t = new TZDate(y, mo - 1, d, h, mi, TZ);
  return Number.isNaN(t.getTime()) ? null : new Date(t.getTime());
}

/**
 * "17:30" → the Date with that Budapest wall-clock time closest to `near`
 * (same day, previous day or next day). Lets a time-only input work across midnight.
 */
export function resolveNearTime(hhmm: string, near: Date): Date | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(normalizeTime(hhmm) ?? "");
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  const ref = local(near);
  let best: Date | null = null;
  for (const dayOffset of [-1, 0, 1]) {
    const c = new TZDate(ref.getFullYear(), ref.getMonth(), ref.getDate() + dayOffset, h, mi, TZ);
    if (!best || Math.abs(c.getTime() - near.getTime()) < Math.abs(best.getTime() - near.getTime())) {
      best = new Date(c.getTime());
    }
  }
  return best;
}

export function formatDuration(min: number) {
  if (min < 60) return `${min} p`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} ó ${m} p` : `${h} ó`;
}

/** Now minus n days (kept out of components: render must stay pure). */
export function daysAgo(n: number) {
  return new Date(Date.now() - n * 86400_000);
}

/** "2000", "20.00", "20", "8:5" → "20:00" / "08:05"; null if not a time. */
export function normalizeTime(v: string): string | null {
  const s = v.trim().replace(/[.,h ]/g, ":");
  let m = /^(\d{1,2}):(\d{1,2})$/.exec(s);
  if (!m && /^\d{3,4}$/.test(s)) m = /^(\d{1,2})(\d{2})$/.exec(s);
  if (!m && /^\d{1,2}$/.test(s)) m = [s, s, "0"] as unknown as RegExpExecArray;
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}


/** Parts for a calendar tile: { month: "dec.", day: "20", weekday: "szo" } */
export function dateParts(d: Date) {
  const l = local(d);
  return { month: format(l, "MMM", { locale: hu }), day: format(l, "d"), weekday: format(l, "EEEEEE", { locale: hu }) };
}

/** The current time (kept out of components: render must stay pure). */
export function now() {
  return new Date();
}
