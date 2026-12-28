// The interface language. Every line is written in English and looked up
// in a Chinese catalog by that English, so a line missing from the catalog
// shows in English rather than as a key. A domain value the catalog does
// not know shows as written, which keeps an unknown enum member readable.

export type Language = "zh" | "en";

export type Values = Record<string, string | number>;

export type Catalog = Record<string, string>;

/** The language for a browser language tag: Chinese for any Chinese, else
 * English. */
export function languageOf(tag: string | null | undefined): Language {
  return /^zh/i.test(tag ?? "") ? "zh" : "en";
}

export const localeOf = (language: Language): string =>
  language === "zh" ? "zh-CN" : "en-US";

/** `line` with its `{name}` placeholders filled from `values`. */
export function format(line: string, values?: Values): string {
  if (!values) return line;
  return line.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match,
  );
}

/** The English line in the interface language. */
export function line(
  language: Language,
  catalog: Catalog,
  english: string,
  values?: Values,
): string {
  return format(
    language === "zh" ? (catalog[english] ?? english) : english,
    values,
  );
}

/** A domain value's name in the interface language, as written when the
 * catalog has no name for it. */
export function term(
  language: Language,
  catalog: Catalog,
  value: string,
): string {
  return language === "zh" ? (catalog[value] ?? value) : value;
}
