import { createHmac, randomBytes } from "node:crypto";
import { basename, isAbsolute, normalize } from "node:path";
import type {
  Agent,
  AgentCapability,
  AgentFeature,
  Exchange,
  History,
  Item,
  Project,
  Session,
} from "@agent-hud/protocol/workbench";
import type { Desktop } from "./desktop.ts";

type Row = Record<string, unknown>;
function row(value: unknown): Row {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid desktop object");
  return value as Row;
}
function rows(value: unknown) {
  if (!Array.isArray(value)) throw new Error("Invalid desktop list");
  return value.map(row);
}
function label(value: unknown) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value)
    ? value
    : undefined;
}
function date(value: unknown) {
  return typeof value === "string" && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString()
    : undefined;
}
export function keys() {
  const salt = randomBytes(32);
  return (...fields: unknown[]) =>
    createHmac("sha256", salt)
      .update(JSON.stringify(fields))
      .digest("base64url");
}
export type Key = ReturnType<typeof keys>;
export interface Grant {
  project: string;
  history: boolean;
  exchanges?: boolean;
  key: Key;
}
function belongs(cwd: unknown, project: string) {
  return (
    typeof cwd === "string" &&
    isAbsolute(cwd) &&
    normalize(cwd) === normalize(project)
  );
}

function capabilities(c: Row): AgentCapability[] {
  const features = {
    discover: "list",
    history: "history",
    agentSend: "send",
    agentReceive: "receive",
    reply: "reply",
    start: "start",
  } as const;
  const result: AgentCapability[] = Object.entries(features).map(
    ([feature, key]) => ({
      feature: feature as AgentFeature,
      state:
        c[key] === true
          ? "available"
          : c[key] === false
            ? "unavailable"
            : "unknown",
      reasonCode: "catalogOnly",
    }),
  );
  result.push({
    feature: "turnEnd",
    state:
      c.delivery === "turnEnd"
        ? "available"
        : c.receive === false
          ? "unavailable"
          : "unknown",
    reasonCode: "catalogOnly",
  });
  result.push({
    feature: "idle",
    state:
      c.idleRoute === "turnEndOnly"
        ? "waitsTurnEnd"
        : c.receive === false
          ? "unavailable"
          : "unknown",
    reasonCode: "noLiveProbe",
  });
  return result;
}

async function exchangeRows(
  desktop: Desktop,
  grant: Grant,
  sessions: Map<string, { session: Session; id: string }>,
) {
  if (!grant.exchanges || !grant.history) return undefined;
  if (!desktop.exchanges)
    throw new Error("Desktop exchange channel unavailable");
  const visible = new Map([...sessions.values()].map((v) => [v.id, v.session]));
  const raw = rows(await desktop.exchanges(grant.project));
  const kept = new Map<string, Exchange>();
  const links = new Map<string, Row>();
  const key = (id: string) => grant.key("exchange", id);
  for (const m of raw) {
    const from = typeof m.from === "string" && visible.get(m.from);
    const to = typeof m.to === "string" && visible.get(m.to);
    if (!from || !to) continue;
    const id = label(m.id),
      state = label(m.state);
    if (
      !id ||
      kept.has(id) ||
      !state ||
      typeof m.asked !== "boolean" ||
      typeof m.sentAtMs !== "number" ||
      !Number.isSafeInteger(m.sentAtMs)
    )
      throw new Error("Invalid exchange metadata");
    links.set(id, m);
    kept.set(id, {
      exchangeId: key(id),
      fromSession: from.sessionKey,
      toSession: to.sessionKey,
      fromAgentKey: from.agentKey,
      toAgentKey: to.agentKey,
      state,
      asked: m.asked,
      sentAt: new Date(m.sentAtMs).toISOString(),
      bodyStatus: "notStored",
    });
  }
  for (const [id, item] of kept) {
    const m = links.get(id)!;
    for (const prop of ["replyTo", "repliedBy"] as const) {
      const link = typeof m[prop] === "string" && kept.get(m[prop]);
      if (
        link &&
        link.fromSession === item.toSession &&
        link.toSession === item.fromSession &&
        link !== item
      )
        item[prop] = link.exchangeId;
    }
  }
  return [...kept.values()];
}

export async function projectView(desktop: Desktop, grant: Grant) {
  const { project, history, key } = grant;
  const [raw, catalog] = await Promise.all([
    desktop.snapshot(),
    desktop.catalog(),
  ]);
  const snapshot = row(raw);
  if (snapshot.mode !== "live") throw new Error("Live desktop required");
  const projectId = key("project", project);
  const agents = new Map<
    string,
    { agent: Agent; features: AgentCapability[]; channel: string }
  >();
  for (const a of rows(catalog)) {
    const id = label(a.agentKey);
    if (!id || typeof a.name !== "string") continue;
    const agentKey = key("agent", id);
    if (agents.has(agentKey)) throw new Error("Duplicate client");
    const c = row(a.capabilities);
    const agent: Agent = {
      agentKey,
      brand: label(a.engine) ?? id,
      clientKey: id,
      label: a.name.slice(0, 128),
      mode: "unknown",
      installState:
        a.installed === true
          ? "installed"
          : a.installed === false
            ? "notInstalled"
            : "unknown",
      availability: "unverified",
      sessionCount: 0,
    };
    const channel = (
      {
        turnEnd: "hook",
        queue: "queue",
        managed: "adapter",
        observer: "observer",
        plugin: "plugin",
      } as MapNames
    )[String(c.delivery)];
    agents.set(agentKey, {
      agent,
      features: capabilities(c),
      channel: typeof channel === "string" ? channel : "unknown",
    });
  }
  const all = rows(snapshot.sessions);
  const duplicates = new Set<unknown>(),
    seen = new Set<unknown>();
  for (const s of all) {
    if (seen.has(s.id)) duplicates.add(s.id);
    seen.add(s.id);
  }
  const sessions = new Map<string, { session: Session; id: string }>();
  for (const s of all) {
    if (
      !belongs(s.cwd, project) ||
      typeof s.id !== "string" ||
      !s.id ||
      duplicates.has(s.id)
    )
      continue;
    const source = label(s.source),
      updatedAt = date(s.updatedAt);
    if (!source || !updatedAt) continue;
    const client = label(s.clientId) ?? source;
    const agentKey = key("agent", client);
    const info = agents.get(agentKey);
    if (info) info.agent.sessionCount++;
    const sessionKey = key("session", projectId, source, client, s.id);
    const state =
      s.state === "running" ||
      s.state === "idle" ||
      s.state === "waiting" ||
      s.state === "archived"
        ? s.state
        : "unverified";
    const title =
      history && typeof s.title === "string" && s.title.trim()
        ? s.title.slice(0, 160)
        : (info?.agent.label ?? source) + " · " + sessionKey.slice(0, 6);
    const session: Session = {
      sessionKey,
      source,
      agentKey: info ? agentKey : undefined,
      updatedAt,
      projectId,
      state,
      title,
      capabilities: [
        {
          action: "read",
          available: history,
          reasonCode: history ? undefined : "scopeRequired",
        },
      ],
      etag: key(sessionKey, state, updatedAt, title),
    };
    sessions.set(sessionKey, { session, id: s.id });
  }
  const summary: Project = {
    projectId,
    name: basename(project),
    sessionCount: sessions.size,
  };
  const exchanges = await exchangeRows(desktop, grant, sessions);
  const revision = key(
    summary,
    exchanges,
    [...sessions.values()].map((v) => v.session),
    [...agents.values()],
  );
  return {
    summary,
    exchanges,
    agents,
    sessions,
    revision,
    checkedAt: new Date().toISOString(),
  };
}

type MapNames = Record<string, string>;
export type View = Awaited<ReturnType<typeof projectView>>;

export async function transcript(
  desktop: Desktop,
  grant: Grant,
  entry: { session: Session; id: string },
): Promise<History> {
  if (!grant.history) throw new Error("Read disabled");
  const detail = row(await desktop.detail(entry.id));
  const s = row(detail.session);
  if (
    !belongs(s.cwd, grant.project) ||
    s.id !== entry.id ||
    s.source !== entry.session.source ||
    grant.key(
      "session",
      entry.session.projectId,
      s.source,
      label(s.clientId) ?? s.source,
      s.id,
    ) !== entry.session.sessionKey
  )
    throw new Error("Desktop session changed");
  const items: Item[] = [];
  for (const [i, m] of rows(detail.messages).entries()) {
    if (
      (m.role !== "user" && m.role !== "assistant") ||
      m.toolCall != null ||
      m.toolCallId != null ||
      typeof m.text !== "string" ||
      !m.text
    )
      continue;
    const cut = m.text.length > 16384;
    items.push({
      itemId: grant.key(
        entry.session.sessionKey,
        m.id ?? i,
        m.timestamp,
        m.text,
      ),
      role: m.role,
      kind: m.role === "user" ? "prompt" : "text",
      text: m.text.slice(0, 16384),
      at: date(m.timestamp),
      cut,
    });
  }
  const availability = detail.messagesPending
    ? "unread"
    : detail.messagesComplete === true && !detail.messagesTruncatedBefore
      ? "here"
      : "partial";
  return {
    items,
    availability,
    revision: grant.key(entry.session.sessionKey, availability, items),
  };
}
