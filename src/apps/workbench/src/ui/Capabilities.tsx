// What the host says an Agent can do for the session in hand: the two
// lines that matter for delivery, pickup and idle wake, then every
// feature, the session's own capabilities and the Agent's channels. What
// the host did not list counts as unavailable; nothing is inferred from an
// installation, a heartbeat or a handshake.
import type {
  Agent,
  AgentCapability,
  AgentChannel,
  Session,
} from "@agent-hud/protocol/workbench";
import { Badge } from "@agent-hud/ui/components/badge";
import { capabilityOf, named } from "../text/terms.ts";
import { Ago, Field, LoadLine, Section } from "./parts.tsx";
import { useLanguage, useStore, useT, useWorkbenchState } from "./context.tsx";

const stateTone = (
  state: string,
): "default" | "destructive" | "secondary" | "outline" =>
  state === "available"
    ? "default"
    : state === "unavailable"
      ? "destructive"
      : state === "unknown"
        ? "outline"
        : "secondary";

const channelTone = (
  state: string,
): "default" | "destructive" | "secondary" | "outline" =>
  state === "ok"
    ? "default"
    : state === "down"
      ? "destructive"
      : state === "unknown"
        ? "outline"
        : "secondary";

function Features({ list }: { list: AgentCapability[] }) {
  const language = useLanguage();
  const t = useT();
  const pickup = capabilityOf(list, "agentReceive");
  const wake = capabilityOf(list, "idle");
  const word = (entry: AgentCapability | undefined) =>
    entry
      ? named(language, "capabilityState", entry.state)
      : t("Missing from the list counts as unavailable.");
  return (
    <>
      <dl className="mt-1 flex flex-col gap-1 text-sm">
        <Field name={t("Pickup")}>{word(pickup)}</Field>
        <Field name={t("Idle wake")}>{word(wake)}</Field>
      </dl>
      <table className="mt-2 w-full text-xs">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="py-1 pr-2 font-medium">{t("Feature")}</th>
            <th className="py-1 pr-2 font-medium">{t("State")}</th>
          </tr>
        </thead>
        <tbody>
          {list.map((entry) => (
            <tr key={entry.feature} data-feature={entry.feature}>
              <td className="py-1 pr-2 align-top">
                {named(language, "feature", entry.feature)}
                {entry.reasonCode && (
                  <span className="block font-mono text-muted-foreground">
                    {entry.reasonCode}
                  </span>
                )}
                {entry.detail && (
                  <span className="block whitespace-normal break-words text-muted-foreground">
                    {entry.detail}
                  </span>
                )}
                {entry.evidenceAt && (
                  <span className="block text-muted-foreground">
                    {t("Evidence")} <Ago iso={entry.evidenceAt} />
                  </span>
                )}
              </td>
              <td className="py-1 align-top">
                <Badge
                  variant={stateTone(entry.state)}
                  data-state={entry.state}
                >
                  {named(language, "capabilityState", entry.state)}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Channels({ channels }: { channels: AgentChannel[] }) {
  const language = useLanguage();
  const t = useT();
  if (channels.length === 0)
    return (
      <p className="text-xs text-muted-foreground">
        {t("No channel information.")}
      </p>
    );
  return (
    <ul className="mt-1 flex flex-col gap-1 text-xs">
      {channels.map((channel) => (
        <li key={channel.channel} className="flex flex-wrap items-center gap-2">
          <span className="font-mono">{channel.channel}</span>
          <Badge
            variant={channelTone(channel.state)}
            data-state={channel.state}
          >
            {named(language, "channel", channel.state)}
          </Badge>
          {channel.lastHeartbeatAt && <Ago iso={channel.lastHeartbeatAt} />}
          {channel.reasonCode && (
            <span className="font-mono text-muted-foreground">
              {channel.reasonCode}
            </span>
          )}
          {channel.hint && (
            <span className="w-full break-words text-muted-foreground">
              {channel.hint}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function AgentFacts({
  agent,
  session,
}: {
  agent: Agent | undefined;
  session: Session;
}) {
  const language = useLanguage();
  const t = useT();
  return (
    <>
      <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
        <Field name={t("Agents")}>
          {agent?.label ?? session.agentKey ?? "—"}
        </Field>
        <Field name={t("Mode")}>
          {named(language, "mode", agent?.mode ?? session.mode ?? "unknown")}
        </Field>
        <Field name={t("Engine")}>
          {agent?.engine ?? session.engine ?? "—"}
        </Field>
        <Field name={t("Version")}>
          {agent?.version ?? session.capabilityVersion ?? "—"}
        </Field>
        <Field name={t("Installed")}>
          {agent ? named(language, "install", agent.installState) : "—"}
        </Field>
        <Field name={t("Availability")}>
          {agent ? named(language, "availability", agent.availability) : "—"}
        </Field>
      </dl>
      <p className="mt-1 text-xs text-muted-foreground">
        {t(
          "Installing, being online or completing a handshake says nothing about whether an Agent can send or receive.",
        )}
      </p>
    </>
  );
}

export function Capabilities() {
  const state = useWorkbenchState();
  const store = useStore();
  const t = useT();
  const language = useLanguage();
  const view = state.session;
  const again = () =>
    void store.refreshSession(new Set(["capabilities", "agents"]), false);
  if (!view)
    return (
      <p className="px-3 py-2 text-sm text-muted-foreground">
        {t("Pick a session to see what its Agent can do for it.")}
      </p>
    );
  const detail = view.detail;
  const list = view.capabilities?.capabilities;
  return (
    <>
      <LoadLine load={view.capabilitiesLoad} again={again} />
      {detail && (
        <Section name={t("The Agent")}>
          <AgentFacts
            agent={state.agents.find(
              (agent) => agent.agentKey === view.agentKey,
            )}
            session={detail}
          />
        </Section>
      )}
      <Section
        name={t("Agent capabilities")}
        note={t("Missing from the list counts as unavailable.")}
      >
        {list ? (
          <Features list={list} />
        ) : (
          view.capabilitiesLoad.status === "ready" && (
            <p className="text-xs text-muted-foreground">
              {t("The host returned no capabilities. Nothing is assumed.")}
            </p>
          )
        )}
      </Section>
      <Section name={t("Session capabilities")}>
        {detail && detail.capabilities.length > 0 ? (
          <ul className="mt-1 flex flex-col gap-1 text-xs">
            {detail.capabilities.map((capability) => (
              <li
                key={capability.action}
                data-action={capability.action}
                data-available={capability.available}
                className="flex flex-wrap items-center gap-2"
              >
                <span>{named(language, "action", capability.action)}</span>
                <Badge variant={capability.available ? "default" : "outline"}>
                  {capability.available
                    ? t("Offered by the host")
                    : t("Not offered")}
                </Badge>
                {capability.delivery && (
                  <span className="text-muted-foreground">
                    {named(language, "delivery", capability.delivery)}
                  </span>
                )}
                {capability.reasonCode && (
                  <span className="text-muted-foreground">
                    {named(language, "reason", capability.reasonCode)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">
            {t("The host returned no capabilities. Nothing is assumed.")}
          </p>
        )}
      </Section>
      <Section name={t("Agent health")}>
        <LoadLine load={view.healthLoad} again={again} />
        {view.health && (
          <>
            <Channels channels={view.health.channels} />
            <p className="mt-1 text-xs text-muted-foreground">
              {t("Checked")} <Ago iso={view.health.checkedAt} />
            </p>
          </>
        )}
      </Section>
    </>
  );
}
