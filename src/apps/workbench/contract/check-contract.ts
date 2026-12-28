// The contract check in one command: the OpenAPI file holds together, it
// still honors the baseline, every example is what its schema says it is,
// and the generated types are the ones this specification produces.
import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadBaseline } from "./baseline.ts";
import { generatedSource } from "./generate.ts";
import {
  examplesPath,
  generatedPath,
  incompatibilities,
  loadSpec,
  operationsOf,
  readJson,
  repoRoot,
  structuralProblems,
  type Json,
  type Spec,
} from "./spec.ts";
import { validate } from "./validate.ts";

export interface Example {
  label: string;
  schema: string;
  value: Json;
  /** An example of what the schema refuses. */
  rejects?: boolean;
}

export function loadExamples(): Example[] {
  return readJson(examplesPath) as Example[];
}

/** Everything wrong with the specification, as lines to print. */
export function contractProblems(
  spec: Spec,
  examples = loadExamples(),
): string[] {
  const problems = structuralProblems(spec);
  problems.push(...incompatibilities(spec, loadBaseline()));
  for (const { label, schema: name, value, rejects } of examples) {
    const schema = spec.components.schemas[name];
    if (!schema) {
      problems.push(`example ${label}: there is no schema ${name}`);
      continue;
    }
    const errors = validate(spec, schema, value);
    if (rejects ? errors.length === 0 : errors.length > 0)
      problems.push(
        rejects
          ? `example ${label}: ${name} accepts what it should refuse`
          : `example ${label}: ${errors.join("; ")}`,
      );
  }
  return problems;
}

/** The generated file's path when it differs from what the specification
 * produces now, else null. */
export async function drifted(spec: Spec): Promise<string | null> {
  const expected = await generatedSource(spec);
  const actual = readFileSync(generatedPath, "utf8");
  return actual === expected ? null : relative(repoRoot, generatedPath);
}

if (
  resolve(process.argv[1] ?? "").toLowerCase() ===
  fileURLToPath(import.meta.url).toLowerCase()
) {
  const spec = loadSpec();
  const problems = contractProblems(spec);
  const path = await drifted(spec);
  if (path)
    problems.push(
      `${path} is not what the specification produces; run generate:contract`,
    );
  if (problems.length) {
    for (const problem of problems) console.error(`- ${problem}`);
    console.error(`\n${problems.length} contract problem(s).`);
    process.exit(1);
  }
  const pending = operationsOf(spec)
    .filter(({ operation }) => operation["x-host-status"] === "pending")
    .map(({ operation }) => operation.operationId);
  console.log(
    `Contract: ${operationsOf(spec).length} operations on ${spec.servers[0].url}, ` +
      `${Object.keys(spec.components.schemas).length} schemas, ` +
      `${loadExamples().length} examples hold, ` +
      `${loadBaseline().operations.length} baseline operations honored, types up to date.`,
  );
  console.log(`Still pending in the host: ${pending.join(", ")}.`);
}
