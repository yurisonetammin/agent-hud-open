// Checks a value against the part of JSON Schema the workbench
// specification uses, so an example can be held to the schema it claims to
// show. It reports what is wrong and where; it never throws on bad data.
import { resolveRef, type Json, type Schema, type Spec } from "./spec.ts";

const dateTime =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

function typeOf(value: Json): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number")
    return Number.isInteger(value) ? "integer" : "number";
  return typeof value;
}

function matchesType(value: Json, type: string): boolean {
  if (type === "integer") return typeOf(value) === "integer";
  if (type === "number") return typeof value === "number";
  if (type === "boolean") return typeof value === "boolean";
  return typeOf(value) === type;
}

/** The errors that keep `value` from being a `schema`; empty when it is one. */
export function validate(
  spec: Spec,
  schema: Schema,
  value: Json,
  where = "$",
): string[] {
  if (schema.$ref) {
    const target = resolveRef(spec, schema.$ref) as Schema;
    return validate(spec, target, value, where);
  }
  const problems: string[] = [];
  if (
    schema.enum &&
    !schema.enum.some(
      (option) => JSON.stringify(option) === JSON.stringify(value),
    )
  )
    problems.push(
      `${where}: ${JSON.stringify(value)} is not one of the enum values`,
    );
  if (
    schema.const !== undefined &&
    JSON.stringify(schema.const) !== JSON.stringify(value)
  )
    problems.push(`${where}: expected ${JSON.stringify(schema.const)}`);
  if (schema.type && !matchesType(value, schema.type)) {
    problems.push(`${where}: expected ${schema.type}, got ${typeOf(value)}`);
    return problems;
  }
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength)
      problems.push(`${where}: shorter than ${schema.minLength}`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength)
      problems.push(`${where}: longer than ${schema.maxLength}`);
    if (schema.pattern && !new RegExp(schema.pattern, "u").test(value))
      problems.push(`${where}: does not match ${schema.pattern}`);
    if (schema.format === "date-time" && !dateTime.test(value))
      problems.push(`${where}: not an RFC 3339 date-time`);
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum)
      problems.push(`${where}: below ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum)
      problems.push(`${where}: above ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems)
      problems.push(`${where}: fewer than ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems)
      problems.push(`${where}: more than ${schema.maxItems} items`);
    if (schema.uniqueItems) {
      const seen = new Set(value.map((item) => JSON.stringify(item)));
      if (seen.size !== value.length) problems.push(`${where}: items repeat`);
    }
    if (schema.items)
      value.forEach((item, index) =>
        problems.push(
          ...validate(spec, schema.items!, item, `${where}[${index}]`),
        ),
      );
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    // A property left undefined is absent: JSON has no undefined.
    const present = Object.entries(value).filter(
      ([, item]) => item !== undefined,
    );
    const names = new Set(present.map(([name]) => name));
    for (const name of schema.required ?? [])
      if (!names.has(name)) problems.push(`${where}: missing ${name}`);
    for (const [name, item] of present)
      if (schema.properties?.[name])
        problems.push(
          ...validate(spec, schema.properties[name], item, `${where}.${name}`),
        );
    if (schema.additionalProperties === false)
      for (const name of names)
        if (!(name in (schema.properties ?? {})))
          problems.push(`${where}: unexpected property ${name}`);
  }
  if (schema.oneOf) {
    const matches = schema.oneOf.filter(
      (member) => validate(spec, member, value, where).length === 0,
    );
    if (matches.length !== 1)
      problems.push(
        `${where}: matches ${matches.length} of ${schema.oneOf.length} oneOf members`,
      );
  }
  for (const member of schema.allOf ?? [])
    problems.push(...validate(spec, member, value, where));
  if (schema.if && schema.then) {
    const branch =
      validate(spec, schema.if, value, where).length === 0
        ? schema.then
        : schema.else;
    if (branch) problems.push(...validate(spec, branch, value, where));
  }
  return problems;
}
