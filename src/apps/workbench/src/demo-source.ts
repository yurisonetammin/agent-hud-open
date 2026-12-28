// The source of the demo: the in-memory mock. It is reachable only through
// the virtual module in `--mode mock`, so no build for a host carries it.
import { createMockApi } from "./mock/api.ts";
import type { Source } from "./source.ts";

export function createSource(): Source {
  return { api: createMockApi().api, demo: true };
}
