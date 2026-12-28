// The compatibility baseline: the operations and schemas of the OpenAPI
// file as they were before the agent routes were added. Written once from
// `git show` and read by check-contract.ts on every run after it, so a
// later edit of the file can be held to what clients were promised.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  baselineOf,
  baselinePath,
  loadSpec,
  readJson,
  repoRoot,
  specPath,
  type Baseline,
} from "./spec.ts";

/** The commit whose OpenAPI file is the baseline: release 0.2.0. */
export const baselineCommit = "3c8df04f";

export function loadBaseline(): Baseline {
  return readJson(baselinePath) as Baseline;
}

if (
  resolve(process.argv[1] ?? "").toLowerCase() ===
  fileURLToPath(import.meta.url).toLowerCase()
) {
  const path = relative(repoRoot, specPath).split(sep).join("/");
  const text = execFileSync("git", ["show", `${baselineCommit}:${path}`], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  const baseline = baselineOf(
    JSON.parse(text) as ReturnType<typeof loadSpec>,
    baselineCommit,
  );
  writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`);
  console.log(
    `Wrote ${relative(repoRoot, baselinePath)} from ${baselineCommit}.`,
  );
}
