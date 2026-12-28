// How the mock answers a read: from the generated operation table, with the
// grants, the cursors and the errors the specification describes. It is a
// plain function of the state, so the in-memory API and the HTTP mock
// server give exactly the same answers.
import {
  workbenchBasePath,
  workbenchOperations,
  type Error as ErrorBody,
  type OperationId,
  type Scope,
} from "@agent-hud/protocol/workbench";
import { failureFromStatus, type Failure } from "../api/errors.ts";
import type { Page, Read, Responses } from "../api/read.ts";
import { mockData, type MockData } from "./data.ts";

export type Auth = "ok" | "unauthorized" | "forbidden" | "offline";

/** What a reply written by hand can be for: a read, or the stream. */
export type Target = OperationId | "events";

/** A reply written out by hand, for what a real host gets wrong: a body of
 * null, an empty body, a page of HTML, a redirect somewhere else, a 200
 * that is not what the specification says. */
export interface RawReply {
  status: number;
  /** The body exactly as sent; an empty string for none. */
  text: string;
  type?: string;
  headers?: Record<string, string>;
}

export interface MockState {
  data: MockData;
  auth: Auth;
  /** Operations this host has not implemented; they answer 501. */
  unimplemented: Set<OperationId>;
  /** Whether /events can resume after `since`; without it a stream that
   * asks to resume starts with a reset notice. */
  resume: boolean;
  /** Answers with this status the next time each operation is read. */
  failures: Map<OperationId, number>;
  /** Answers with this, exactly, the next time each target is read. */
  replies: Map<Target, RawReply>;
  /** How long each operation takes to answer from now on; the loopback
   * server waits as the in-memory API does. */
  slows: Map<OperationId, number>;
  revision: number;
  correlation: number;
}

export interface MockResponse {
  status: number;
  body: unknown;
  /** Set when the answer is written by hand and must go as it is. */
  raw?: RawReply;
}

/** The reply written for a target, if one is waiting; it is spent here. */
export function takeReply(
  state: MockState,
  target: Target,
): RawReply | undefined {
  const reply = state.replies.get(target);
  state.replies.delete(target);
  return reply;
}

/** What a hand-written body says when it is JSON; nothing when it is not. */
function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function mockState(data = mockData()): MockState {
  return {
    data,
    auth: "ok",
    unimplemented: new Set(),
    resume: false,
    failures: new Map(),
    replies: new Map(),
    slows: new Map(),
    revision: 1,
    correlation: 0,
  };
}

export const revisionOf = (state: MockState) => `r_${state.revision}`;

/** The next revision, after data changed; every reader sees it. */
export function advance(state: MockState): string {
  state.revision += 1;
  return revisionOf(state);
}

function error(
  state: MockState,
  status: number,
  code: string,
  message: string,
): MockResponse {
  const body: ErrorBody & { retryAfterMs?: number } = {
    code,
    message,
    correlationId: `c_${++state.correlation}`,
  };
  if (status === 429 || status === 503) body.retryAfterMs = 1500;
  return { status, body };
}

/** A cursor names the last item of the page before it. */
function page<T>(
  items: T[],
  keyOf: (item: T) => string,
  parameters: Page,
  wrap: (items: T[], next?: string) => object,
): { status: 200; body: object } {
  const limit = parameters.limit ?? 40;
  const start = parameters.cursor
    ? items.findIndex((item) => keyOf(item) === parameters.cursor) + 1
    : 0;
  const slice = items.slice(start, start + limit);
  const last = slice[slice.length - 1];
  return {
    status: 200,
    body: wrap(
      slice,
      start + limit < items.length && last ? keyOf(last) : undefined,
    ),
  };
}

function granted(state: MockState, scope: Scope): boolean {
  if (scope === "authenticated" || scope === "public" || scope === "pairing")
    return true;
  return (state.data.me.scopes as readonly string[]).includes(scope);
}

/** The answer to one read, with the state's side effects on it: a failure
 * is consumed, a correlation id is spent. */
export function respond(state: MockState, read: Read): MockResponse {
  // A reply written by hand comes first, whatever the state says.
  const raw = takeReply(state, read.operation);
  if (raw) return { status: raw.status, body: parsed(raw.text), raw };
  if (state.auth === "offline")
    return error(state, 503, "host_unreachable", "宿主暂时无法连接");
  if (state.auth === "unauthorized")
    return error(state, 401, "unauthorized", "设备会话无效或已过期");
  if (state.auth === "forbidden")
    return error(state, 403, "forbidden", "设备无权访问这个项目");
  const operation = workbenchOperations[read.operation];
  if (state.unimplemented.has(read.operation))
    return error(
      state,
      501,
      "not_implemented",
      `宿主尚未实现 ${operation.method} ${workbenchBasePath}${operation.path}`,
    );
  if (read.operation !== "me" && !granted(state, operation.scope))
    return error(
      state,
      403,
      "scope_missing",
      `设备缺少 ${operation.scope} 权限`,
    );
  const injected = state.failures.get(read.operation);
  if (injected !== undefined) {
    state.failures.delete(read.operation);
    return error(state, injected, "injected", "模拟失败");
  }
  const data = state.data;
  const revision = revisionOf(state);
  const visible = (sessionKey: string) =>
    data.sessions.some((session) => session.sessionKey === sessionKey);
  const notFound = () => error(state, 404, "not_found", "对象不存在或无权访问");
  const listing = <T>(items: T[], keyOf: (item: T) => string) =>
    page(items, keyOf, read.parameters as Page, (slice, next) => ({
      items: slice,
      next,
      revision,
    }));

  switch (read.operation) {
    case "me":
      return { status: 200, body: { ...data.me, revision } };
    case "projects":
      return listing(data.projects, (item) => item.projectId);
    case "sessions":
      return listing(
        data.sessions.filter(
          (session) =>
            read.parameters.projectId === undefined ||
            session.projectId === read.parameters.projectId,
        ),
        (item) => item.sessionKey,
      );
    case "agents":
      return listing(
        data.agents.filter(
          (agent) =>
            agent.sessionCount === 0 ||
            read.parameters.projectId === undefined ||
            data.sessions.some(
              (session) =>
                session.agentKey === agent.agentKey &&
                session.projectId === read.parameters.projectId,
            ),
        ),
        (item) => item.agentKey,
      );
    case "session": {
      const session = data.sessions.find(
        (entry) => entry.sessionKey === read.parameters.sessionKey,
      );
      return session
        ? { status: 200, body: { ...session, etag: `"v${state.revision}"` } }
        : notFound();
    }
    case "history": {
      const items = data.history[read.parameters.sessionKey];
      if (!items || !visible(read.parameters.sessionKey)) return notFound();
      // `before` is the first item of the page in hand; the page returned
      // is the stretch older than it, oldest first.
      const end = read.parameters.before
        ? items.findIndex((item) => item.itemId === read.parameters.before)
        : items.length;
      if (end < 0) return error(state, 410, "cursor_expired", "历史游标已失效");
      const limit = read.parameters.limit ?? 40;
      const slice = items.slice(Math.max(0, end - limit), end);
      return {
        status: 200,
        body: {
          availability: "here",
          items: slice,
          ...(end > limit && slice[0] ? { before: slice[0].itemId } : {}),
          revision,
        },
      };
    }
    case "operations":
      return listing(
        data.operations.filter(
          (item) =>
            read.parameters.sessionKey === undefined ||
            item.sessionKey === read.parameters.sessionKey,
        ),
        (item) => item.operationId,
      );
    case "operation": {
      const item = data.operations.find(
        (entry) => entry.operationId === read.parameters.operationId,
      );
      return item ? { status: 200, body: item } : notFound();
    }
    case "requests":
      return listing(data.requests, (item) => item.requestKey);
    case "exchanges":
      // Only exchanges whose both ends the device may see.
      return listing(
        data.exchanges.filter(
          (item) =>
            visible(item.fromSession) &&
            visible(item.toSession) &&
            (read.parameters.sessionKey === undefined ||
              item.fromSession === read.parameters.sessionKey ||
              item.toSession === read.parameters.sessionKey),
        ),
        (item) => item.exchangeId,
      );
    case "held":
      return listing(
        data.held.filter((item) => visible(item.fromSession)),
        (item) => item.messageKey,
      );
    case "agentCapabilities": {
      if (
        !data.agents.some(
          (agent) => agent.agentKey === read.parameters.agentKey,
        )
      )
        return notFound();
      const { projectId, sessionKey } = read.parameters;
      const body: Responses["agentCapabilities"] = {
        agentKey: read.parameters.agentKey,
        ...(projectId ? { projectId } : {}),
        ...(sessionKey ? { sessionKey } : {}),
        capabilities: data.capabilities[read.parameters.agentKey] ?? [],
        capabilityVersion: "demo-1",
        evaluatedAt: new Date().toISOString(),
        revision,
      };
      return { status: 200, body };
    }
    case "agentHealth": {
      if (
        !data.agents.some(
          (agent) => agent.agentKey === read.parameters.agentKey,
        )
      )
        return notFound();
      return {
        status: 200,
        body: {
          agentKey: read.parameters.agentKey,
          channels: data.health[read.parameters.agentKey] ?? [],
          checkedAt: new Date().toISOString(),
          revision,
        },
      };
    }
    default:
      return error(state, 501, "not_implemented", "宿主尚未实现这个接口");
  }
}

/** The failure an HTTP client would make of a mock response. */
export function failureOfResponse(
  response: MockResponse,
  operation: OperationId,
): Failure {
  // The body may be null, or nothing: an authorization status is one
  // whatever came with it.
  const body = response.body as Partial<ErrorBody> | null | undefined;
  if (body?.code === "host_unreachable") return { kind: "offline" };
  return failureFromStatus(
    response.status,
    operation,
    typeof body?.retryAfterMs === "number" ? body.retryAfterMs : undefined,
  );
}
