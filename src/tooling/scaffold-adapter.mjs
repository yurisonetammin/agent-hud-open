#!/usr/bin/env node
// Writes a starter adapter folder: manifest, script and a one-page readme.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const id = process.argv[2] ?? "custom-demo";
const dir = process.argv[3] ?? join(process.cwd(), id);
if (!/^custom-[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) {
  console.error("id must be custom-<slug>");
  process.exit(1);
}
mkdirSync(dir, { recursive: true });
writeFileSync(
  join(dir, "manifest.json"),
  `${JSON.stringify(
    {
      schema: "agenthud.adapter.v1",
      id,
      name: id,
      version: "0.1.0",
      protocol: { min: 1, max: 1 },
      systems: ["windows", "macos", "linux"],
      engine: "script",
      executable: "adapter.mjs",
      args: [],
      capabilities: ["list", "history", "start", "send", "receive", "reply"],
      permissions: ["sessions", "messages", "history", "start"],
    },
    null,
    2,
  )}\n`,
);
writeFileSync(
  join(dir, "README.md"),
  `# ${id}\n\nImport \`manifest.json\` in Settings → Experimental → Custom agents.\nApproving does not start the program; Enable does.\n`,
);
console.log(dir);
