// What the page is given to read the workbench through. The same pages run
// on either source: the same-origin HTTP client, or the in-memory mock
// behind the demo entry. The pages never learn which, beyond the banner.
import type { WorkbenchApi } from "./api/workbench-api.ts";

export interface Source {
  api: WorkbenchApi;
  /** The demo: synthetic data and no host, said so on every page. */
  demo: boolean;
}
