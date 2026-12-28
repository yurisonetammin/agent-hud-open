// Writes src/packages/protocol/src/workbench.ts from the OpenAPI file: one
// TypeScript type per schema, and the table of operations both the client
// and the mock read paths and scopes from. The output is formatted and then
// compared verbatim by check-contract.ts, so it is never edited by hand.
// Only syntax Node can strip is written, since tests import it as is.
import { writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as prettier from "prettier";
import {
  generatedPath,
  loadSpec,
  operationsOf,
  refName,
  repoRoot,
  type Json,
  type Schema,
  type Spec,
} from "./spec.ts";

const header = [
  "// Generated from docs/windows-workbench.openapi.json by",
  "// src/apps/workbench/contract/generate.ts. Do not edit it: run",
  "// `pnpm --filter @agent-hud/workbench generate:contract`, then",
  "// `pnpm --filter @agent-hud/workbench check:contract` to catch drift.",
  "",
  "/** An opaque key: 1–128 characters of letters, digits, `_` and `-`. It is",
  " * sent back exactly as received, never parsed or built from parts. */",
  "export type OpaqueKey = string;",
  "",
  "/** An RFC 3339 date-time. */",
  "export type DateTime = string;",
];

const pascal = (name: string) =>
  name ? name[0].toUpperCase() + name.slice(1) : "";
const literal = (values: Json[]) =>
  values.map((value) => JSON.stringify(value)).join(" | ");
const wrap = (type: string) => (/\s|\|/.test(type) ? `(${type})` : type);

class Types {
  private readonly spec: Spec;
  private readonly taken: Set<string>;
  private readonly names = new Map<string, string>();
  private pending: [string, Schema][] = [];
  private readonly out: string[] = [];

  constructor(spec: Spec) {
    this.spec = spec;
    this.taken = new Set(Object.keys(spec.components.schemas));
  }

  generate(): string[] {
    for (const [name, schema] of Object.entries(this.spec.components.schemas))
      this.schema(name, schema);
    return this.out;
  }

  /** A string or integer key. */
  private scalar(schema: Schema): string {
    if (schema.format === "date-time") return "DateTime";
    return schema.pattern ? "OpaqueKey" : "string";
  }

  /** An inline enum is named for the owner it first appears in, so
   * `Session.state` becomes `SessionState` and `Me.scopes` becomes `MeScope`
   * (only an array's items lose their plural). */
  private named(
    owner: string,
    property: string,
    schema: Schema,
    plural: boolean,
  ): string {
    const key = `${owner}.${property}`;
    const known = this.names.get(key);
    if (known) return known;
    const base =
      pascal(owner) + pascal(plural ? property.replace(/s$/, "") : property);
    let name = base;
    for (let index = 2; this.taken.has(name); index++) name = base + index;
    this.taken.add(name);
    this.names.set(key, name);
    this.pending.push([name, schema]);
    return name;
  }

  /** The type expression for `schema`; `owner.property` names an inline enum
   * when `name` is set, which is only at the top level of a named schema. */
  private type(
    schema: Schema,
    owner: string,
    property: string,
    name: boolean,
    plural = false,
  ): string {
    if (schema.$ref) return refName(schema.$ref);
    if (schema.enum)
      return name
        ? this.named(owner, property, schema, plural)
        : literal(schema.enum);
    if (schema.oneOf)
      return schema.oneOf
        .map((member) => wrap(this.type(member, owner, property, false)))
        .join(" | ");
    switch (schema.type) {
      case "string":
        return this.scalar(schema);
      case "integer":
      case "number":
        return "number";
      case "boolean":
        return "boolean";
      case "array":
        return `${wrap(this.type(schema.items ?? {}, owner, property, name, true))}[]`;
      case "object":
        return this.object(schema, owner + pascal(property), !name);
      default:
        return "unknown";
    }
  }

  /** An object literal type. `inline` keeps enum members in place, as a
   * member of a oneOf has no name of its own to give them. */
  private object(schema: Schema, owner: string, inline: boolean): string {
    const required = new Set(schema.required ?? []);
    const lines = Object.entries(schema.properties ?? {}).flatMap(
      ([name, property]) => [
        ...(property.description ? [`/** ${property.description} */`] : []),
        `${name}${required.has(name) ? "" : "?"}: ${this.type(property, owner, name, !inline)};`,
      ],
    );
    return ["{", ...lines, "}"].join("\n");
  }

  /** A schema that requires some properties when another has one value, as
   * `HeldDecision` does for steer, becomes a union of the two shapes. */
  private conditional(schema: Schema, owner: string): string | null {
    const rule = (schema.allOf ?? []).find(
      (member) => member.if?.properties && member.then?.required?.length,
    );
    const field =
      rule &&
      Object.entries(rule.if!.properties!).find(
        ([, s]) => s.const !== undefined,
      );
    if (!rule || !field) return null;
    const [name, condition] = field;
    const value = literal([condition.const!]);
    const variant = (match: boolean) => {
      const required = new Set([
        ...(schema.required ?? []),
        ...(match ? rule.then!.required! : []),
      ]);
      const lines = Object.entries(schema.properties ?? {}).map(
        ([property, shape]) => {
          const base = this.type(shape, owner, property, true);
          const type =
            property !== name
              ? base
              : match
                ? value
                : `Exclude<${base}, ${value}>`;
          return `${property}${required.has(property) ? "" : "?"}: ${type};`;
        },
      );
      return ["{", ...lines, "}"].join("\n");
    };
    return `${variant(false)}\n  | ${variant(true)}`;
  }

  private schema(name: string, schema: Schema): void {
    const doc = schema.description ? `/** ${schema.description} */` : "";
    let body: string;
    // An enum stays on one line: the file has a length limit, and a union
    // broken onto one value per line would spend most of it.
    if (schema.enum)
      body = `// prettier-ignore\nexport type ${name} = ${literal(schema.enum)};`;
    else if (schema.type === "string")
      body = `export type ${name} = ${this.scalar(schema)};`;
    else if (schema.oneOf)
      body = `export type ${name} =\n  | ${schema.oneOf
        .map((member) => this.type(member, name, "", false))
        .join("\n  | ")};`;
    else {
      const union = this.conditional(schema, name);
      body = `export type ${name} = ${union ?? this.object(schema, name, false)};`;
    }
    const pending = this.pending;
    this.pending = [];
    for (const [hoisted, shape] of pending) this.schema(hoisted, shape);
    this.out.push(doc, body, "");
  }
}

function operations(spec: Spec): string[] {
  const rows = operationsOf(spec).map(
    ({ method, path, operation }) =>
      `  ${operation.operationId}: { method: "${method}", path: ${JSON.stringify(path)}, scope: ${JSON.stringify(operation["x-scope"] ?? "")} },`,
  );
  return [
    "/** The same-origin path every workbench request is relative to. */",
    `export const workbenchBasePath = ${JSON.stringify(spec.servers[0].url)};`,
    "",
    "/** Every operation, by operationId: the HTTP method, the path relative to",
    " * `workbenchBasePath` and the grant it needs. The client builds its",
    " * requests from this table and the mock answers from it, so both stay",
    " * on the specification. */",
    "// prettier-ignore",
    "export const workbenchOperations = {",
    ...rows,
    "} as const satisfies Record<string, { method: string; path: string; scope: string }>;",
    "",
    "export type OperationId = keyof typeof workbenchOperations;",
    'export type Scope = (typeof workbenchOperations)[OperationId]["scope"];',
    'export type Method = (typeof workbenchOperations)[OperationId]["method"];',
  ];
}

export async function generatedSource(spec: Spec): Promise<string> {
  const text = [
    ...header,
    "",
    ...new Types(spec).generate(),
    ...operations(spec),
  ].join("\n");
  const options = await prettier.resolveConfig(generatedPath);
  return prettier.format(`${text}\n`, {
    ...options,
    parser: "typescript",
    filepath: generatedPath,
  });
}

if (
  resolve(process.argv[1] ?? "").toLowerCase() ===
  fileURLToPath(import.meta.url).toLowerCase()
) {
  writeFileSync(generatedPath, await generatedSource(loadSpec()));
  console.log(`Wrote ${relative(repoRoot, generatedPath)}.`);
}
