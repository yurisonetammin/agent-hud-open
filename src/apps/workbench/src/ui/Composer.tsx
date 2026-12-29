import { QueueMessage } from "./QueueMessage.tsx";
import type { Capability, Session } from "@agent-hud/protocol/workbench";
import type { Language } from "../text/language.ts";
import type { Key } from "../text/messages.ts";
import { named, sessionCapability } from "../text/terms.ts";
import {
  useLanguage,
  useT,
  useWorkbenchState,
  useWorkbench,
} from "./context.tsx";
import type { T } from "./context.tsx";

/** Why a control stays disabled, from the host's own word for the session. */
export function why(
  t: T,
  language: Language,
  session: Session | null,
  action: Capability["action"],
): string {
  const capability = sessionCapability(session, action);
  if (!capability) return t("Missing from the list counts as unavailable.");
  if (capability.available) return t("Read-only in this phase");
  if (!capability.reasonCode)
    return t("Missing from the list counts as unavailable.");
  return `${named(language, "reason", capability.reasonCode)} (${capability.reasonCode})`;
}

const controls: [Capability["action"], Key][] = [
  ["send", "Send"],
  ["interrupt", "Interrupt"],
  ["steer", "Steer"],
];

export function Composer() {
  const state = useWorkbenchState();
  const t = useT();
  const language = useLanguage();
  const view = state.session;
  const { demo } = useWorkbench();
  if (!view) return null;
  if (
    !demo &&
    state.me?.scopes.includes("send") &&
    view.detail &&
    view.detail.sessionKey === view.sessionKey &&
    sessionCapability(view.detail, "send")
  )
    return (
      <QueueMessage
        key={state.me.deviceId + ":" + view.sessionKey}
        me={state.me}
        session={view.detail}
      />
    );
  return (
    <section
      className="border-t px-4 py-2"
      aria-label={t("Writing")}
      data-testid="composer"
    >
      <p className="mb-2 text-xs text-muted-foreground">
        {t(
          "Sending, approving, cancelling and resending are not wired to the host yet. This page sends nothing.",
        )}
      </p>
      <textarea
        disabled
        rows={2}
        aria-label={t("Message")}
        placeholder={t("Read-only in this phase")}
        className="mb-2 w-full resize-none rounded-md border bg-background px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-60"
      />
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {controls.map(([action, name]) => (
          <li key={action} className="flex items-center gap-2 text-xs">
            <button
              type="button"
              disabled
              data-action={action}
              title={why(t, language, view.detail, action)}
              className="rounded-md border bg-background px-3 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t(name)}
            </button>
            <span className="text-muted-foreground" data-reason={action}>
              {why(t, language, view.detail, action)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
