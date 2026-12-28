// What each read's answer must look like, checked as it arrives: a host
// that answers 200 with null, or with a number where a transcript's text
// should be, is reported as a data error on that part of the page. Nothing
// wrongly shaped is drawn, and nothing of it reaches another session. What
// the shapes do not know passes: an enum member or a property this client
// has not heard of shows as "unknown", as before.
import type { ReadOperation } from "./read.ts";

export type Shape =
  | "string"
  | "number"
  | "boolean"
  | { list: Shape }
  | { fields: Readonly<Record<string, Field>> };

export interface Field {
  required: boolean;
  shape: Shape;
}

type Fields = Readonly<Record<string, Field>>;

const required = (shape: Shape): Field => ({ required: true, shape });
const optional = (shape: Shape): Field => ({ required: false, shape });
const list = (item: Shape): Shape => ({ list: item });
const object = (fields: Fields): Shape => ({ fields });
/** A page of a list: its items, the cursor for more, the revision. */
const page = (item: Fields): Shape =>
  object({
    items: required(list(object(item))),
    next: optional("string"),
    revision: required("string"),
  });

const key = "string";
const flag = "boolean";
const count = "number";

const capability: Fields = {
  action: required(key),
  available: required(flag),
  reasonCode: optional(key),
  delivery: optional(key),
  options: optional(list(key)),
};

const session: Fields = {
  sessionKey: required(key),
  projectId: required(key),
  source: required(key),
  title: required(key),
  state: required(key),
  updatedAt: required(key),
  turnId: optional(key),
  capabilities: required(list(object(capability))),
  agentKey: optional(key),
  adapterInstance: optional(key),
  nativeId: optional(key),
  engine: optional(key),
  mode: optional(key),
  capabilityVersion: optional(key),
  etag: required(key),
};

const receipt: Fields = {
  operationId: required(key),
  kind: required(key),
  state: required(key),
  sessionKey: optional(key),
  turnId: optional(key),
  reasonCode: optional(key),
  updatedAt: required(key),
  etag: required(key),
  agentKey: optional(key),
  capabilityVersion: optional(key),
  revision: optional(key),
  turnState: optional(key),
};

const question: Fields = {
  answerKey: required(key),
  question: required(key),
  options: required(list(key)),
  multiSelect: required(flag),
  allowCustom: required(flag),
};

const request: Fields = {
  requestKey: required(key),
  sessionKey: required(key),
  kind: required(key),
  summary: required(key),
  questions: optional(list(object(question))),
  plan: optional(key),
  decisions: required(list(key)),
  expiresAt: optional(key),
  etag: required(key),
};

const exchange: Fields = {
  exchangeId: required(key),
  fromSession: required(key),
  toSession: required(key),
  replyTo: optional(key),
  state: required(key),
  sentAt: required(key),
  preview: optional(key),
  asked: optional(flag),
  repliedBy: optional(key),
  turnId: optional(key),
  reasonCode: optional(key),
  endedAt: optional(key),
  fromAgentKey: optional(key),
  toAgentKey: optional(key),
  text: optional(key),
  bodyStatus: optional(key),
};

const held: Fields = {
  messageKey: required(key),
  fromSession: required(key),
  toSession: required(key),
  state: required(key),
  reasonCode: optional(key),
  actions: required(list(key)),
  etag: required(key),
  turnId: optional(key),
  expiresAt: optional(key),
};

const agent: Fields = {
  agentKey: required(key),
  brand: required(key),
  clientKey: required(key),
  label: required(key),
  engine: optional(key),
  version: optional(key),
  mode: required(key),
  installState: required(key),
  availability: required(key),
  sessionCount: required(count),
};

const agentCapability: Fields = {
  feature: required(key),
  state: required(key),
  reasonCode: optional(key),
  detail: optional(key),
  evidenceAt: optional(key),
  version: optional(key),
};

const channel: Fields = {
  channel: required(key),
  state: required(key),
  lastHeartbeatAt: optional(key),
  reasonCode: optional(key),
  hint: optional(key),
};

/** The shape of each read's answer, by operation: what the specification
 * says must be there and of what kind. */
export const shapes: Readonly<Record<ReadOperation, Shape>> = {
  me: object({
    deviceId: required(key),
    label: required(key),
    scopes: required(list(key)),
    projects: required(list(key)),
    csrfToken: required(key),
    expiresAt: required(key),
    revision: required(key),
  }),
  projects: page({
    projectId: required(key),
    name: required(key),
    sessionCount: required(count),
  }),
  sessions: page(session),
  session: object(session),
  history: object({
    availability: required(key),
    items: required(
      list(
        object({
          itemId: required(key),
          turnId: optional(key),
          kind: required(key),
          role: required(key),
          text: required(key),
          at: optional(key),
          cut: optional(flag),
          turnState: optional(key),
        }),
      ),
    ),
    before: optional(key),
    revision: required(key),
  }),
  operations: page(receipt),
  operation: object(receipt),
  requests: page(request),
  exchanges: page(exchange),
  held: page(held),
  agents: page(agent),
  agentCapabilities: object({
    agentKey: required(key),
    projectId: optional(key),
    sessionKey: optional(key),
    capabilities: required(list(object(agentCapability))),
    capabilityVersion: required(key),
    evaluatedAt: required(key),
    revision: required(key),
  }),
  agentHealth: object({
    agentKey: required(key),
    projectId: optional(key),
    channels: required(list(object(channel))),
    checkedAt: required(key),
    revision: required(key),
  }),
};

const kindOf = (value: unknown): string =>
  value === null
    ? "null"
    : Array.isArray(value)
      ? "an array"
      : typeof value === "object"
        ? "an object"
        : `a ${typeof value}`;

/** The first place `value` does not have `shape`, in plain words, or null. */
export function problem(
  shape: Shape,
  value: unknown,
  where: string,
): string | null {
  if (typeof shape === "string")
    return typeof value === shape
      ? null
      : `${where}: ${shape} expected, ${kindOf(value)} received`;
  if ("list" in shape) {
    if (!Array.isArray(value))
      return `${where}: array expected, ${kindOf(value)} received`;
    for (let at = 0; at < value.length; at += 1) {
      const found = problem(shape.list, value[at], `${where}[${at}]`);
      if (found) return found;
    }
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return `${where}: object expected, ${kindOf(value)} received`;
  for (const [name, field] of Object.entries(shape.fields)) {
    const got = (value as Record<string, unknown>)[name];
    if (got === undefined) {
      if (field.required) return `${where}.${name}: missing`;
      continue;
    }
    const found = problem(field.shape, got, `${where}.${name}`);
    if (found) return found;
  }
  return null;
}

/** Why an answer to a read cannot be drawn, or null when it can. */
export function malformed(
  operation: ReadOperation,
  value: unknown,
): string | null {
  return problem(shapes[operation], value, "$");
}
