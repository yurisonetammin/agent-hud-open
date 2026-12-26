#!/usr/bin/env node
// Writes a starter adapter folder: manifest, script and a one-page readme.
import {
  copyFileSync,
  constants,
  existsSync,
  mkdirSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";

const id = process.argv[2] ?? "custom-demo";
const dir = process.argv[3] ?? join(process.cwd(), id);
if (id.length > 63 || !/^custom-[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) {
  console.error("id must be custom-<slug>");
  process.exit(1);
}
if (
  ["manifest.json", "README.md", "adapter.mjs"].some((file) =>
    existsSync(join(dir, file)),
  )
)
  throw new Error("Refusing to overwrite existing adapter files");
mkdirSync(dir, { recursive: true });
const script = resolve(dir, "adapter.mjs");
copyFileSync(
  new URL(
    "../crates/adapters/examples/custom-demo/adapter.mjs",
    import.meta.url,
  ),
  script,
  constants.COPYFILE_EXCL,
);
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
      executable: process.execPath,
      args: [script],
      capabilities: [
        "list",
        "history",
        "start",
        "send",
        "receive",
        "reply",
        "cancel",
      ],
      permissions: ["sessions", "messages", "history", "start"],
    },
    null,
    2,
  )}\n`,
  { flag: "wx" },
);
writeFileSync(
  join(dir, "README.md"),
  `# ${id}\n\nImport \`manifest.json\` in Settings → Experimental → Custom agents.\nApproving does not start the program; Enable does.\n`,
  { flag: "wx" },
);
console.log(dir);
