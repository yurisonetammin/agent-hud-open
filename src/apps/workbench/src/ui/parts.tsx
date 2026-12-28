// The small pieces every pane draws: a read in flight or failed, an empty
// list, a time, a named field.
import type { ReactNode } from "react";
import { Button } from "@agent-hud/ui/components/button";
import { Skeleton } from "@agent-hud/ui/components/skeleton";
import type { Failure } from "../api/errors.ts";
import type { Load } from "../state/model.ts";
import { deadline, time } from "../text/time.ts";
import { useLanguage, useT, type T } from "./context.tsx";

/** Why a read failed, as a line. Empty when the read was only cancelled. */
export function failureText(t: T, failure: Failure): string {
  switch (failure.kind) {
    case "unauthorized":
      return t("Not authorized. Pair this browser with the desktop app again.");
    case "forbidden":
      return t(
        "Forbidden. This browser may not use the workbench for these projects.",
      );
    case "offline":
      return t("The host is unreachable.");
    case "unimplemented":
      return `${t("Not implemented by the host")} (${failure.operation})`;
    case "malformed":
      // Said with where: whoever runs the host can find it at once.
      return `${t("The host's answer was not shaped as the specification says")} (${failure.operation}): ${failure.detail}`;
    case "notFound":
    case "gone":
      return t("Not found, or not visible to this browser");
    case "busy":
      return t("The host is busy. Try again shortly.");
    case "invalid":
      return t("The host refused the request.");
    case "error":
      return `${t("The host answered with an error.")} HTTP ${failure.status}`;
    case "aborted":
      return "";
  }
}

/** A read in flight or failed, or nothing once it is done. */
export function LoadLine({
  load,
  again,
}: {
  load: Load;
  /** Reads again, offered when the read failed. */
  again?: () => void;
}) {
  const t = useT();
  if (load.status === "idle" || load.status === "ready") return null;
  if (load.status === "loading")
    return (
      <Skeleton
        className="my-2 h-4 w-2/3"
        data-testid="loading"
        aria-label={t("Loading…")}
      />
    );
  const text = failureText(t, load.failure);
  if (!text) return null;
  return (
    <div
      role="status"
      data-testid="load-failed"
      className="flex flex-wrap items-center gap-2 py-1 text-xs text-muted-foreground"
    >
      <span>{text}</span>
      {again && (
        <Button size="xs" variant="outline" onClick={again}>
          {t("Retry")}
        </Button>
      )}
    </div>
  );
}

/** A list with nothing in it. */
export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-3 py-2 text-sm text-muted-foreground">{children}</p>;
}

/** How long ago, as a time element. */
export function Ago({ iso }: { iso: string | undefined }) {
  const language = useLanguage();
  if (!iso) return null;
  const date = new Date(iso);
  return (
    <time
      dateTime={iso}
      title={Number.isNaN(date.getTime()) ? undefined : date.toLocaleString()}
      className="tabular-nums"
    >
      {time(language, iso)}
    </time>
  );
}

/** A deadline as an absolute time, or that it has passed. */
export function Until({ iso }: { iso: string | undefined }) {
  const language = useLanguage();
  const t = useT();
  const at = deadline(language, iso);
  if (!at) return null;
  return (
    <span className={at.passed ? "text-destructive" : undefined}>
      {at.passed ? t("Expired") : t("Expires {time}", { time: at.text })}
    </span>
  );
}

/** A named value, one under another on a narrow pane. */
export function Field({
  name,
  children,
  title,
}: {
  name: string;
  children: ReactNode;
  title?: string;
}) {
  return (
    <div className="min-w-0" title={title}>
      <dt className="text-xs text-muted-foreground">{name}</dt>
      <dd className="truncate text-sm">{children}</dd>
    </div>
  );
}

/** A section of a list, under its name. */
export function Section({
  name,
  note,
  children,
}: {
  name: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section className="border-t px-3 py-2 first:border-t-0">
      <h3 className="text-xs font-medium text-muted-foreground">{name}</h3>
      {note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
      {children}
    </section>
  );
}

/** A key the page shows as it is, so it can be told from another. */
export function Code({ value }: { value: string | undefined }) {
  if (!value) return null;
  return (
    <span className="font-mono text-xs text-muted-foreground break-all">
      {value}
    </span>
  );
}
