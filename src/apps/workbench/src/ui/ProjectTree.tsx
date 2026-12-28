// The left pane: the projects, under the selected one its sessions, and
// the Agents the host lists, with or without sessions. Two sessions of one
// Agent on different instances, or with the same native id, are two rows.
import type { Agent, Project, Session } from "@agent-hud/protocol/workbench";
import type { Load } from "../state/model.ts";
import { named } from "../text/terms.ts";
import { useLanguage, useStore, useT, useWorkbenchState } from "./context.tsx";
import { Ago, LoadLine } from "./parts.tsx";

const idle: Load = { status: "idle" };

export function agentLabel(agents: Agent[], key: string | undefined): string {
  return agents.find((agent) => agent.agentKey === key)?.label ?? key ?? "";
}

/** One session: its title, then the Agent, the mode and the state that tell
 * it from another row with the same title. */
export function SessionRow({
  session,
  agents,
  selected,
  onOpen,
}: {
  session: Session;
  agents: Agent[];
  selected: boolean;
  onOpen: (sessionKey: string) => void;
}) {
  const language = useLanguage();
  return (
    <button
      type="button"
      data-session-key={session.sessionKey}
      aria-current={selected ? "true" : undefined}
      onClick={() => onOpen(session.sessionKey)}
      className="flex w-full flex-col gap-0.5 rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-current:bg-accent"
    >
      <span className="w-full truncate text-sm">{session.title}</span>
      <span className="flex w-full gap-1 text-xs text-muted-foreground">
        <span className="truncate">{agentLabel(agents, session.agentKey)}</span>
        <span aria-hidden="true">·</span>
        <span className="shrink-0">
          {named(language, "mode", session.mode ?? "unknown")}
        </span>
        <span aria-hidden="true">·</span>
        <span className="shrink-0">
          {named(language, "session", session.state)}
        </span>
        <span className="ml-auto shrink-0">
          <Ago iso={session.updatedAt} />
        </span>
      </span>
    </button>
  );
}

function AgentRow({
  agent,
  pressed,
  onToggle,
}: {
  agent: Agent;
  pressed: boolean;
  onToggle: () => void;
}) {
  const language = useLanguage();
  const t = useT();
  return (
    <button
      type="button"
      data-agent-key={agent.agentKey}
      aria-pressed={pressed}
      onClick={onToggle}
      title={t(
        "Installing, being online or completing a handshake says nothing about whether an Agent can send or receive.",
      )}
      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent"
    >
      <span className="min-w-0 flex-1 truncate text-sm">{agent.label}</span>
      <span className="shrink-0 text-xs text-muted-foreground">
        {agent.sessionCount === 0
          ? t("no sessions")
          : named(language, "mode", agent.mode)}
      </span>
      <span
        data-availability={agent.availability}
        className={`size-2 shrink-0 rounded-full ${
          agent.availability === "online"
            ? "bg-primary"
            : agent.availability === "offline"
              ? "bg-muted-foreground"
              : "bg-muted-foreground/50"
        }`}
      />
    </button>
  );
}

export function ProjectTree() {
  const state = useWorkbenchState();
  const store = useStore();
  const t = useT();
  const {
    projects,
    projectsLoad,
    selection,
    sessions,
    sessionsLoad,
    sessionsNext,
    agents,
    agentsLoad,
  } = state;
  const projectId = selection.projectId ?? "";
  const all = sessions[projectId] ?? [];
  const list = selection.agentKey
    ? all.filter((session) => session.agentKey === selection.agentKey)
    : all;
  const load = sessionsLoad[projectId] ?? idle;
  const repeated = (project: Project) =>
    projects.filter((other) => other.name === project.name).length > 1;
  const agentFilter = agents.find(
    (agent) => agent.agentKey === selection.agentKey,
  );

  return (
    <>
      <div className="scroll">
        <h2 className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">
          {t("Projects")}
        </h2>
        <LoadLine
          load={projectsLoad}
          again={() => void store.refreshLists(["projects"])}
        />
        <ul>
          {projects.map((project) => {
            const selected = project.projectId === selection.projectId;
            return (
              <li key={project.projectId}>
                <button
                  type="button"
                  data-project-id={project.projectId}
                  aria-current={selected ? "true" : undefined}
                  onClick={() => store.selectProject(project.projectId)}
                  title={
                    repeated(project)
                      ? t("Same name as another project; told apart by its ID")
                      : undefined
                  }
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-current:bg-accent"
                >
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {project.name}
                  </span>
                  {repeated(project) && (
                    <span className="font-mono text-xs text-muted-foreground">
                      {project.projectId}
                    </span>
                  )}
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {project.sessionCount}
                  </span>
                </button>
                {selected && (
                  <ul className="ml-2 border-l border-border pl-1.5">
                    <li>
                      <LoadLine
                        load={load}
                        again={() => void store.refreshLists(["sessions"])}
                      />
                    </li>
                    {agentFilter && (
                      <li className="px-2 py-1 text-xs text-muted-foreground">
                        {agentFilter.label}
                      </li>
                    )}
                    {list.map((session) => (
                      <li key={session.sessionKey}>
                        <SessionRow
                          session={session}
                          agents={agents}
                          selected={session.sessionKey === selection.sessionKey}
                          onOpen={store.selectSession}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        {load.status === "ready" && all.length === 0 && (
          <p className="px-3 py-2 text-sm text-muted-foreground">
            {t("This project has no sessions yet.")}
          </p>
        )}
        {load.status === "ready" && all.length > 0 && list.length === 0 && (
          <p className="px-3 py-2 text-sm text-muted-foreground">
            {t("No session matches this agent.")}
          </p>
        )}
        {projects.length === 0 && projectsLoad.status === "ready" && (
          <p className="px-3 py-2 text-sm text-muted-foreground">
            {t("No projects are authorized.")}
          </p>
        )}
        {sessionsNext[projectId] && (
          <button
            type="button"
            onClick={() => void store.moreSessions()}
            className="mx-2 my-1 rounded-md px-2 py-1 text-xs text-primary hover:underline"
          >
            {t("More sessions")}
          </button>
        )}
      </div>
      <div className="scroll border-t">
        <h2 className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">
          {t("Agents")}
        </h2>
        <LoadLine
          load={agentsLoad}
          again={() => void store.refreshLists(["agents"])}
        />
        <button
          type="button"
          aria-pressed={selection.agentKey === null}
          onClick={() => store.selectAgent(null)}
          className="flex w-full items-center rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent"
        >
          {t("All agents")}
        </button>
        <ul>
          {agents.map((agent) => (
            <li key={agent.agentKey}>
              <AgentRow
                agent={agent}
                pressed={selection.agentKey === agent.agentKey}
                onToggle={() =>
                  store.selectAgent(
                    selection.agentKey === agent.agentKey
                      ? null
                      : agent.agentKey,
                  )
                }
              />
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
