// Explicit local development only. No default project, engine or credential.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { desktop } from "./desktop.ts";
import { localHost } from "./server.ts";

const { values } = parseArgs({
  options: {
    project: { type: "string" },
    engine: { type: "string" },
    cert: { type: "string" },
    key: { type: "string" },
    client: { type: "string" },
    history: { type: "boolean" },
    exchanges: { type: "boolean" },
    "send-codex": { type: "string" },
  },
});
const { project, engine, cert, key, client, history } = values;
if (!project || !engine || !cert || !key || !client)
  throw new Error(
    "Required: --project <directory> --engine <absolute path> --cert <server.pem> --key <server.key> --client <client.pem> [--history [--exchanges] [--send-codex <UUID>]]",
  );
const host = await localHost({
  project,
  desktop: desktop(engine),
  history,
  exchanges: values.exchanges,
  sendCodex: values["send-codex"],
  cert: readFileSync(cert),
  key: readFileSync(key),
  clientCert: readFileSync(client),
});
console.log(
  (values["send-codex"]
    ? "Local workbench, one Codex queue (15 min) "
    : "Local read-only workbench (15 min) ") +
    host.origin +
    "  history=" +
    Boolean(history) +
    " exchanges=" +
    Boolean(values.exchanges),
);
process.once("SIGINT", host.close);
process.once("SIGTERM", host.close);
