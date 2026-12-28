// A read from the workbench, in the terms of the specification: one of the
// GET operations and its parameters. Both data sources, the same-origin
// client and the in-memory mock, answer the same `Read` with the same type,
// so the pages cannot tell them apart and neither can build a URL of its own.
import {
  workbenchOperations,
  type AgentCapabilities,
  type AgentHealth,
  type Agents,
  type Exchanges,
  type HeldPage,
  type History,
  type Me,
  type Operations,
  type Projects,
  type Receipt,
  type Requests,
  type Session,
  type Sessions,
} from "@agent-hud/protocol/workbench";

export interface Page {
  cursor?: string;
  limit?: number;
}

/** What each read returns, by operation. Only GET operations are here:
 * this phase of the workbench never writes. */
export interface Responses {
  me: Me;
  projects: Projects;
  sessions: Sessions;
  session: Session;
  history: History;
  operations: Operations;
  operation: Receipt;
  requests: Requests;
  exchanges: Exchanges;
  held: HeldPage;
  agents: Agents;
  agentCapabilities: AgentCapabilities;
  agentHealth: AgentHealth;
}

export type ReadOperation = keyof Responses;

/** The read operations by name, for whatever routes requests by operation:
 * the mock HTTP server reads a request, the tests read the specification. */
export const readOperations = [
  "me",
  "projects",
  "sessions",
  "session",
  "history",
  "operations",
  "operation",
  "requests",
  "exchanges",
  "held",
  "agents",
  "agentCapabilities",
  "agentHealth",
] as const satisfies readonly ReadOperation[];

export interface ReadParameters {
  me: Record<never, never>;
  projects: Page;
  sessions: Page & { projectId?: string };
  session: { sessionKey: string };
  history: Page & { sessionKey: string; before?: string };
  operations: Page & { sessionKey?: string };
  operation: { operationId: string };
  requests: Page;
  exchanges: Page & { sessionKey?: string };
  held: Page;
  agents: Page & { projectId?: string };
  agentCapabilities: {
    agentKey: string;
    projectId?: string;
    sessionKey?: string;
  };
  agentHealth: { agentKey: string; projectId?: string };
}

/** A read as a discriminated union: for each operation, exactly its own
 * parameters, so a switch on `operation` knows which fields are there. */
export type Read<O extends ReadOperation = ReadOperation> = O extends unknown
  ? { operation: O; parameters: ReadParameters[O] }
  : never;

export interface Locator {
  method: string;
  /** The operation's path with its path parameters in place. */
  path: string;
  /** The query string with its `?`, or empty. */
  query: string;
}

/** Where a read goes: from the generated operation table, never written out
 * by hand. A parameter fills its `{placeholder}` in the path or becomes a
 * query parameter; the query is sorted so a read has one address. */
export function locate(read: Read): Locator {
  const operation = workbenchOperations[read.operation];
  let path: string = operation.path;
  const query = new URLSearchParams();
  const parameters = read.parameters as Record<
    string,
    string | number | undefined
  >;
  for (const [name, value] of Object.entries(parameters)) {
    if (value === undefined) continue;
    const placeholder = `{${name}}`;
    if (path.includes(placeholder))
      path = path.replace(placeholder, encodeURIComponent(String(value)));
    else query.set(name, String(value));
  }
  query.sort();
  const text = query.toString();
  return {
    method: operation.method,
    path,
    query: text ? `?${text}` : "",
  };
}
