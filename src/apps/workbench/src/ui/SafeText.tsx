// Message text on the page: text nodes only, verbatim, with line breaks
// and repeated spaces kept. An absolute http(s) address is an ordinary
// anchor opened in its own tab, whose text is the address itself; there is
// no HTML, no image, no style and no rewriting in anything a model or a
// host wrote.
import { Fragment } from "react";
import { pieces } from "../text/safe-text.ts";

export function SafeText({ text }: { text: string }) {
  return (
    <span className="whitespace-pre-wrap wrap-anywhere">
      {pieces(text).map((piece, at) =>
        piece.kind === "link" ? (
          <a
            key={at}
            href={piece.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            referrerPolicy="no-referrer"
            className="text-primary underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            {piece.text}
          </a>
        ) : (
          <Fragment key={at}>{piece.text}</Fragment>
        ),
      )}
    </span>
  );
}
