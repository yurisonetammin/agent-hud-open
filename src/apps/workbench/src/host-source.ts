// The source of the pages served by a host: the same-origin HTTP client.
import { createHttpApi } from "./api/http.ts";
import type { Source } from "./source.ts";

export function createSource(): Source {
  return { api: createHttpApi(), demo: false };
}
