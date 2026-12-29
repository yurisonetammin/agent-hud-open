import {
  workbenchOperations as routes,
  type Me,
  type AgentCapabilities,
  type AgentHealth,
} from "@agent-hud/protocol/workbench";
import type { Desktop } from "./desktop.ts";
import { type View, type Grant, transcript } from "./projection.ts";

export class Fault extends Error {
  status: number;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
  }
}

function paging(params: URLSearchParams) {
  const raw = params.get("limit") ?? "50";
  if (!/^(100|[1-9]\d?)$/.test(raw)) throw new Fault(400, "invalidLimit");
  return Number(raw);
}

function offset(
  total: number,
  cursor: string | null,
  token: (i: number) => string,
  initial: number,
) {
  if (cursor === null) return initial;
  for (let i = 1; i < total; i++) if (token(i) === cursor) return i;
  throw new Fault(410, "expiredCursor");
}

function page<T>(
  grant: Grant,
  params: URLSearchParams,
  resource: string,
  items: T[],
  revision: string,
) {
  const token = (i: number) => grant.key(resource, revision, i);
  const start = offset(items.length, params.get("cursor"), token, 0);
  const end = start + paging(params);
  return {
    items: items.slice(start, end),
    revision,
    next: end < items.length ? token(end) : undefined,
  };
}

export async function read(
  path: string,
  params: URLSearchParams,
  desktop: Desktop,
  grant: Grant,
  view: View,
  expiresAt: string,
) {
  const { summary, agents, sessions, revision, checkedAt } = view;
  const { projectId } = summary;
  if (params.has("projectId") && params.get("projectId") !== projectId)
    throw new Fault(403, "projectDenied");
  for (const k of params.keys())
    if (params.getAll(k).length !== 1)
      throw new Fault(400, "duplicateParameter");
  if (path === routes.me.path)
    return {
      deviceId: grant.key("device"),
      label: "Local development",
      projects: [projectId],
      scopes: [
        "list",
        ...(grant.history ? ["read" as const] : []),
        ...(grant.history && grant.exchanges ? ["exchanges" as const] : []),
        ...(grant.history && grant.send ? ["send" as const] : []),
      ],
      csrfToken: grant.key("csrf"),
      expiresAt,
      revision,
    } satisfies Me;
  if (path === routes.exchanges.path) {
    if (!grant.history || !grant.exchanges || !view.exchanges)
      throw new Fault(403, "exchangesDenied");
    const sessionKey = params.get("sessionKey");
    if (sessionKey !== null && !sessions.has(sessionKey))
      throw new Fault(404, "sessionUnknown");
    const items = view.exchanges.filter(
      (m) =>
        sessionKey === null ||
        m.fromSession === sessionKey ||
        m.toSession === sessionKey,
    );
    return page(
      grant,
      params,
      path + "/" + (sessionKey ?? ""),
      items,
      revision,
    );
  }
  if (path === routes.projects.path)
    return page(grant, params, path, [summary], revision);
  if (grant.send && grant.history && view.operations) {
    if (path === routes.operations.path) {
      const session = params.get("sessionKey");
      if (session !== null && !sessions.has(session))
        throw new Fault(404, "sessionUnknown");
      return page(
        grant,
        params,
        path + "/" + (session ?? ""),
        view.operations.filter(
          (item) => session === null || item.sessionKey === session,
        ),
        revision,
      );
    }
    const op = /^\/operations\/([\w-]+)$/.exec(path);
    if (op) {
      const found = view.operations.find((item) => item.operationId === op[1]);
      if (!found) throw new Fault(404, "operationUnknown");
      return found;
    }
  }
  if (path === routes.sessions.path)
    return page(
      grant,
      params,
      path,
      [...sessions.values()].map((v) => v.session),
      revision,
    );
  if (path === routes.agents.path)
    return page(
      grant,
      params,
      path,
      [...agents.values()].map((v) => v.agent),
      revision,
    );
  const agent = /^\/agents\/([\w-]+)\/(capabilities|health)$/.exec(path);
  if (agent) {
    const agentKey = agent[1],
      info = agents.get(agentKey);
    if (!info) throw new Fault(404, "agentUnknown");
    const sessionKey = params.get("sessionKey") ?? undefined;
    if (
      sessionKey !== undefined &&
      sessions.get(sessionKey)?.session.agentKey !== agentKey
    )
      throw new Fault(404, "sessionMismatch");
    const selected = sessionKey ? sessions.get(sessionKey) : undefined;
    const queue = selected?.session.capabilities.find(
      (c) => c.action === "send",
    );
    if (agent[2] === "health")
      return {
        agentKey,
        projectId,
        channels: [
          {
            channel: info.channel,
            state: queue ? (queue.available ? "ok" : "degraded") : "unknown",
            reasonCode: queue
              ? queue.available
                ? "queueReady"
                : "sessionUnavailable"
              : selected?.desktopWake
                ? "local_wake_only"
                : "noLiveProbe",
          },
        ],
        checkedAt,
        revision,
      } satisfies AgentHealth;
    const capabilities = info.features.map((entry) => {
      if (
        entry.feature === "idle" &&
        selected?.desktopWake &&
        entry.state !== "unavailable"
      )
        return {
          ...entry,
          state: "desktopWakeOnly" as const,
          reasonCode: "local_wake_only",
        };
      if (entry.feature === "history" && !grant.history)
        return {
          ...entry,
          state: "needsAuthorization" as const,
          reasonCode: "scopeRequired",
        };
      // A driver exists for this brand. A session still needs its own
      // reachability and caller evidence before it can be marked ready.
      if (
        sessionKey &&
        entry.state === "available" &&
        entry.feature !== "discover"
      )
        return {
          ...entry,
          state: "unknown" as const,
          reasonCode: "noLiveProbe",
        };
      return entry;
    });
    if (queue)
      capabilities.push({
        feature: "userSend",
        state: queue.available ? "available" : "unavailable",
        reasonCode: queue.available ? "queueReady" : "sessionUnavailable",
      });
    return {
      agentKey,
      projectId,
      sessionKey,
      capabilities,
      capabilityVersion: grant.key(agentKey, capabilities, info.channel),
      evaluatedAt: checkedAt,
      revision,
    } satisfies AgentCapabilities;
  }
  const session = /^\/sessions\/([\w-]+)(\/history)?$/.exec(path);
  if (session) {
    const entry = sessions.get(session[1]);
    if (!entry) throw new Fault(404, "sessionUnknown");
    if (!session[2]) return entry.session;
    if (!grant.history) throw new Fault(403, "readDenied");
    const limit = paging(params);
    const history = await transcript(desktop, grant, entry);
    const token = (i: number) => grant.key("history", history.revision, i);
    const count = history.items.length;
    const end = offset(count, params.get("before"), token, count);
    const start = Math.max(0, end - limit);
    return {
      ...history,
      items: history.items.slice(start, end),
      before: start ? token(start) : undefined,
    };
  }
  throw new Fault(501, "notImplemented");
}
