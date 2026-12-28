// Small hooks the pages share.
import { useEffect, useState } from "react";

/** Whether the screen is narrow: below 1024 pixels, the panes are shown
 * one at a time. */
export function useNarrow(): boolean {
  const query = "(max-width: 1023px)";
  const [narrow, setNarrow] = useState(() =>
    typeof matchMedia === "undefined" ? false : matchMedia(query).matches,
  );
  useEffect(() => {
    const media = matchMedia(query);
    const change = () => setNarrow(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  return narrow;
}

/** Putting text on the clipboard, and whether it just went there. */
export function useCopy(): [boolean, (text: string) => void] {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = (text: string) => {
    void navigator.clipboard?.writeText(text).then(() => setCopied(true));
  };
  return [copied, copy];
}
