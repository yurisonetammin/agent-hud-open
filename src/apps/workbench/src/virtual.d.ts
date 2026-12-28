// The data source a build binds to the page: the demo's in-memory mock in
// `--mode mock`, the same-origin HTTP client otherwise (see vite.config.ts).
declare module "virtual:workbench-source" {
  import type { Source } from "./source.ts";
  export function createSource(): Source;
}
