import { format } from "date-fns";
import { hu } from "date-fns/locale";
import { TZDate } from "@date-fns/tz";

export const TZ = "Europe/Budapest";

export function formatDateTime(d: Date) {
  return format(new TZDate(d, TZ), "yyyy. MMM d. HH:mm", { locale: hu });
}

export function formatTime(d: Date) {
  return format(new TZDate(d, TZ), "HH:mm");
}
