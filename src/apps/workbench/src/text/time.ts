// A time on the page: how long ago for anything under a day, else the date
// and time, in the interface language.
import { localeOf, type Language } from "./language.ts";

const now = () => Date.now();

export function time(
  language: Language,
  iso: string | undefined,
  at: number = now(),
): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const seconds = Math.round((date.getTime() - at) / 1000);
  const locale = localeOf(language);
  if (Math.abs(seconds) < 60)
    return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(
      0,
      "second",
    );
  if (Math.abs(seconds) < 86_400) {
    const [unit, size] =
      Math.abs(seconds) < 3600
        ? (["minute", 60] as const)
        : (["hour", 3600] as const);
    return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(
      Math.trunc(seconds / size),
      unit,
    );
  }
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/** A deadline as an absolute time, with whether it has passed. */
export function deadline(
  language: Language,
  iso: string | undefined,
  at: number = now(),
): { text: string; passed: boolean } | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return {
    text: new Intl.DateTimeFormat(localeOf(language), {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date),
    passed: date.getTime() < at,
  };
}
