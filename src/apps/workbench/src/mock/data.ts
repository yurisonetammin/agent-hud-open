// Synthetic data for the demo and the tests. Nothing here is a real
// session, message, account or path: every id is invented, and each case
// the task book asks to see is in here on purpose. Times are relative to
// the moment the data is built, so the pages read naturally.
import type {
  Agent,
  AgentCapability,
  AgentChannel,
  Exchange,
  Held,
  Item,
  Me,
  MeScope,
  Project,
  Receipt,
  Request,
  Session,
} from "@agent-hud/protocol/workbench";
import { capabilities, health } from "./abilities.ts";
import { agents, projects, sessions } from "./catalog.ts";
import { exchanges, held, operations, requests } from "./flows.ts";
import { transcripts } from "./transcripts.ts";

export interface MockData {
  me: Me;
  projects: Project[];
  agents: Agent[];
  sessions: Session[];
  /** By sessionKey, oldest first. */
  history: Record<string, Item[]>;
  operations: Receipt[];
  requests: Request[];
  exchanges: Exchange[];
  held: Held[];
  /** By agentKey. */
  capabilities: Record<string, AgentCapability[]>;
  /** By agentKey. */
  health: Record<string, AgentChannel[]>;
}

export const scopes: MeScope[] = [
  "list",
  "read",
  "decide",
  "exchanges",
  "held",
];

export function mockData(now = Date.now()): MockData {
  const at = (secondsAgo: number) =>
    new Date(now - secondsAgo * 1000).toISOString();
  return {
    me: {
      deviceId: "dev_demo",
      label: "演示浏览器",
      scopes,
      projects: projects.map((entry) => entry.projectId),
      csrfToken: "demo-placeholder",
      expiresAt: at(-3600),
      revision: "r_1",
    },
    projects,
    agents,
    sessions: sessions(at),
    history: transcripts(at),
    operations: operations(at),
    requests: requests(at),
    exchanges: exchanges(at),
    held: held(at),
    capabilities: capabilities(at),
    health: health(at),
  };
}
