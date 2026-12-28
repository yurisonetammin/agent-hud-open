// The workbench contract as docs/windows-workbench.openapi.json states it:
// where its files live, how an operation and a schema are read, and what
// change counts as breaking. Everything here is plain data in, plain data
// out, so the checks run the same from a script and from a test.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const appRoot = resolve(import.meta.dirname, "..");
export const repoRoot = resolve(appRoot, "..", "..", "..");
export const specPath = resolve(
  repoRoot,
  "docs",
  "windows-workbench.openapi.json",
);
export const generatedPath = resolve(
  repoRoot,
  "src",
  "packages",
  "protocol",
  "src",
  "workbench.ts",
);
export const baselinePath = resolve(appRoot, "contract", "baseline.json");
export const examplesPath = resolve(appRoot, "contract", "examples.json");

export type Json =
  null | boolean | number | string | Json[] | { [name: string]: Json };

/** The part of JSON Schema the workbench specification uses. */
export interface Schema {
  $ref?: string;
  type?: string;
  enum?: Json[];
  const?: Json;
  description?: string;
  format?: string;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean | Schema;
  items?: Schema;
  oneOf?: Schema[];
  allOf?: Schema[];
  if?: Schema;
  then?: Schema;
  else?: Schema;
}

export interface Parameter {
  name: string;
  in: string;
  required?: boolean;
  description?: string;
  schema?: Schema;
}

export interface Response {
  description?: string;
  content?: Record<string, { schema?: Schema }>;
}

export interface Operation {
  operationId: string;
  summary?: string;
  description?: string;
  "x-scope"?: string;
  "x-host-status"?: string;
  parameters?: Parameter[];
  responses: Record<string, Response>;
}

export interface Spec {
  openapi: string;
  info: { title: string; version: string; description?: string };
  servers: { url: string }[];
  paths: Record<string, Record<string, Operation>>;
  components: {
    schemas: Record<string, Schema>;
    responses: Record<string, Response>;
  };
}

export function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

export function loadSpec(path = specPath): Spec {
  return readJson(path) as Spec;
}

const methods = new Set([
  "get",
  "put",
  "post",
  "delete",
  "options",
  "head",
  "patch",
  "trace",
]);

export interface Entry {
  method: string;
  path: string;
  operation: Operation;
}

export function operationsOf(spec: Spec): Entry[] {
  return Object.entries(spec.paths).flatMap(([path, item]) =>
    Object.entries(item)
      .filter(([method]) => methods.has(method))
      .map(([method, operation]) => ({
        method: method.toUpperCase(),
        path,
        operation,
      })),
  );
}

/** `#/components/schemas/Name` names `Name`; anything else is not a reference
 * this specification makes. */
export function refName(ref: string): string {
  const match = /^#\/components\/(schemas|responses)\/([A-Za-z0-9_-]+)$/.exec(
    ref,
  );
  if (!match) throw new Error(`unsupported reference ${ref}`);
  return match[2];
}

export function resolveRef(spec: Spec, ref: string): Schema | Response {
  const group = ref.includes("/responses/") ? "responses" : "schemas";
  const named = spec.components[group][refName(ref)];
  if (!named) throw new Error(`dangling reference ${ref}`);
  return named;
}

/** Every `$ref` anywhere in a value, documents included. */
export function refsIn(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(refsIn);
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([key, inner]) =>
      key === "$ref" && typeof inner === "string" ? [inner] : refsIn(inner),
    );
  return [];
}

/** Structural problems a reader of the file would hit before any comparison
 * with the baseline. */
export function structuralProblems(spec: Spec): string[] {
  const problems: string[] = [];
  if (spec.openapi !== "3.1.1") problems.push(`openapi is ${spec.openapi}`);
  const base = spec.servers?.[0]?.url ?? "";
  if (!base.startsWith("/"))
    problems.push(`servers[0].url must be a same-origin path, got ${base}`);
  const seen = new Map<string, string>();
  for (const { method, path, operation } of operationsOf(spec)) {
    const where = `${method} ${path}`;
    const earlier = seen.get(operation.operationId);
    if (earlier)
      problems.push(
        `operationId ${operation.operationId} is on ${earlier} and ${where}`,
      );
    seen.set(operation.operationId, where);
    if (!/^[A-Za-z0-9_-]+$/.test(operation.operationId))
      problems.push(`${where}: operationId ${operation.operationId}`);
    if (!operation.summary) problems.push(`${where}: no summary`);
    if (!operation["x-scope"]) problems.push(`${where}: no x-scope`);
    if (!operation.responses?.default)
      problems.push(`${where}: no default error response`);
    for (const ref of refsIn(operation))
      try {
        resolveRef(spec, ref);
      } catch (error) {
        problems.push(`${where}: ${(error as Error).message}`);
      }
  }
  for (const ref of refsIn(spec.components))
    try {
      resolveRef(spec, ref);
    } catch (error) {
      problems.push(`components: ${(error as Error).message}`);
    }
  return problems;
}

/** What a client written against `was` can no longer rely on in `is`. An
 * added optional property, enum value or operation is fine; anything a
 * client may depend on going away or narrowing is not. */
export function schemaChange(was: Schema, is: Schema, where: string): string[] {
  if (was.$ref || is.$ref)
    return was.$ref === is.$ref
      ? []
      : [`${where}: reference ${was.$ref} became ${is.$ref}`];
  if (was.enum || is.enum) {
    if (!was.enum || !is.enum) return [`${where}: enum changed kind`];
    const kept = new Set(is.enum.map((value) => JSON.stringify(value)));
    return was.enum
      .filter((value) => !kept.has(JSON.stringify(value)))
      .map((value) => `${where}: enum lost ${JSON.stringify(value)}`);
  }
  if (was.oneOf || is.oneOf) {
    if (!was.oneOf || !is.oneOf || was.oneOf.length !== is.oneOf.length)
      return [`${where}: oneOf changed shape`];
    return was.oneOf.flatMap((member, index) =>
      schemaChange(member, is.oneOf![index], `${where}/oneOf/${index}`),
    );
  }
  if (was.type !== is.type)
    return [`${where}: type ${was.type} became ${is.type}`];
  const problems: string[] = [];
  if (was.format !== is.format)
    problems.push(`${where}: format ${was.format} became ${is.format}`);
  if (was.pattern !== is.pattern)
    problems.push(`${where}: pattern ${was.pattern} became ${is.pattern}`);
  if (
    was.const !== undefined &&
    JSON.stringify(was.const) !== JSON.stringify(is.const)
  )
    problems.push(`${where}: const changed`);
  // A limit may loosen, never tighten.
  const limits = [
    ["minLength", "loosenDown"],
    ["minimum", "loosenDown"],
    ["minItems", "loosenDown"],
    ["maxLength", "loosenUp"],
    ["maximum", "loosenUp"],
    ["maxItems", "loosenUp"],
  ] as const;
  for (const [limit, direction] of limits) {
    const before = was[limit];
    const after = is[limit];
    if (before === undefined || after === undefined) continue;
    if (direction === "loosenDown" ? after > before : after < before)
      problems.push(`${where}: ${limit} ${before} became ${after}`);
  }
  if (was.uniqueItems && !is.uniqueItems)
    problems.push(`${where}: items are no longer unique`);
  if (was.items || is.items) {
    if (!was.items || !is.items) problems.push(`${where}: items changed kind`);
    else problems.push(...schemaChange(was.items, is.items, `${where}/items`));
  }
  const required = new Set(is.required ?? []);
  for (const name of was.required ?? [])
    if (!required.has(name))
      problems.push(`${where}: ${name} is no longer required`);
  for (const [name, property] of Object.entries(was.properties ?? {})) {
    const now = is.properties?.[name];
    if (!now) problems.push(`${where}: property ${name} removed`);
    else problems.push(...schemaChange(property, now, `${where}/${name}`));
  }
  return problems;
}

/** The baseline record: what the first 24 operations and their schemas
 * promised, kept so a later edit can be held to it. */
export interface Baseline {
  source: string;
  operations: {
    operationId: string;
    method: string;
    path: string;
    scope: string;
    parameters: Parameter[];
    responses: string[];
  }[];
  schemas: Record<string, Schema>;
}

export function baselineOf(spec: Spec, source: string): Baseline {
  return {
    source,
    operations: operationsOf(spec)
      .map(({ method, path, operation }) => ({
        operationId: operation.operationId,
        method,
        path,
        scope: operation["x-scope"] ?? "",
        parameters: operation.parameters ?? [],
        responses: Object.keys(operation.responses).sort(),
      }))
      .sort((a, b) => a.operationId.localeCompare(b.operationId)),
    schemas: spec.components.schemas,
  };
}

export function incompatibilities(spec: Spec, baseline: Baseline): string[] {
  const problems: string[] = [];
  const now = new Map(
    operationsOf(spec).map((entry) => [entry.operation.operationId, entry]),
  );
  for (const was of baseline.operations) {
    const entry = now.get(was.operationId);
    if (!entry) {
      problems.push(
        `operation ${was.operationId} (${was.method} ${was.path}) is gone`,
      );
      continue;
    }
    const label = `${was.method} ${was.path}`;
    if (entry.method !== was.method || entry.path !== was.path)
      problems.push(
        `${was.operationId} moved from ${label} to ${entry.method} ${entry.path}`,
      );
    if ((entry.operation["x-scope"] ?? "") !== was.scope)
      problems.push(
        `${label}: scope ${was.scope} became ${entry.operation["x-scope"]}`,
      );
    for (const parameter of was.parameters) {
      const is = entry.operation.parameters?.find(
        (candidate) =>
          candidate.name === parameter.name && candidate.in === parameter.in,
      );
      if (!is)
        problems.push(
          `${label}: parameter ${parameter.in} ${parameter.name} removed`,
        );
      else if (!!is.required !== !!parameter.required)
        problems.push(`${label}: parameter ${parameter.name} required changed`);
      else if (parameter.schema && is.schema)
        problems.push(
          ...schemaChange(
            parameter.schema,
            is.schema,
            `${label} ${parameter.name}`,
          ),
        );
    }
    for (const code of was.responses)
      if (!(code in entry.operation.responses))
        problems.push(`${label}: response ${code} removed`);
  }
  for (const [name, was] of Object.entries(baseline.schemas)) {
    const is = spec.components.schemas[name];
    if (!is) problems.push(`schema ${name} is gone`);
    else problems.push(...schemaChange(was, is, `schema ${name}`));
  }
  return problems;
}
