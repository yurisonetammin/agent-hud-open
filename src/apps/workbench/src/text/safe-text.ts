// Message text as the page shows it: exactly what the host sent. The one
// thing drawn differently is an absolute http or https address, which
// becomes a link whose text is the address itself, so nothing is rewritten.
// Script, data and file addresses stay the text they were. Nothing here
// produces HTML, and no image is ever loaded.
export type Piece =
  { kind: "text"; text: string } | { kind: "link"; text: string; href: string };

/** The address a link may open at, or null when it must stay text: only an
 * absolute http or https address. Script, data and file URLs, protocol-
 * relative and relative paths are all refused. */
export function safeHref(href: string): string | null {
  try {
    const url = new URL(href);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/** An absolute http or https address as written in a line of text. It ends
 * at whitespace, at a quote or bracket, and at Chinese and full-width
 * punctuation, which never belongs to it. */
const address = /https?:\/\/[^\s<>"'`()\[\]{}\u3000-\u303f\uff00-\uffef]+/g;

/** The text as its pieces. Joined again, they are exactly `text`. */
export function pieces(text: string): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const match of text.matchAll(address)) {
    const start = match.index;
    if (start === undefined) continue;
    // A full stop or a comma after an address ends the sentence, not it.
    const written = match[0].replace(/[.,;:!?]+$/, "");
    const href = safeHref(written);
    if (!href) continue;
    if (start > at) out.push({ kind: "text", text: text.slice(at, start) });
    out.push({ kind: "link", text: written, href });
    at = start + written.length;
  }
  if (at < text.length) out.push({ kind: "text", text: text.slice(at) });
  return out;
}
