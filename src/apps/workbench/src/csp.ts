// The Content-Security-Policy of the built page, set in a meta tag: scripts,
// styles, connections and fonts from the page's own origin only; no inline
// script, no objects, no base or form targets. Inline style stays allowed
// because Tailwind and Radix inject it. The development server needs
// React's inline refresh preamble, so only the build gets the tag.
import type { Plugin } from "vite";

export const policy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

export function contentSecurityPolicy(): Plugin {
  return {
    name: "workbench-content-security-policy",
    apply: "build",
    transformIndexHtml: () => [
      {
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: policy },
        injectTo: "head-prepend",
      },
    ],
  };
}
