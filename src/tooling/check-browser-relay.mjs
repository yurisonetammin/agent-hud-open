// Run against the local Windows build while its main process is up.
// A non-actionable request exercises IPC without recording an installation,
// changing a draft, or asking the browser for any real page data.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const app = resolve(process.argv[2] ?? "bin/m1-live/Agent HUD.exe");
function frame(text) {
  const body = Buffer.from(text);
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length);
  return Buffer.concat([header, body]);
}
function exchange(origin, input, expected) {
  const result = spawnSync(app, [origin], {
    windowsHide: true,
    timeout: 15000,
    input,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, expected);
  return result.stdout;
}
const probe = frame(JSON.stringify({ type: "relay-test" }));
for (const id of [
  "iihocfnohlhbepcckimekpoioandkpkl",
  "eaihfcfnoaafgcggajlbegjnfjinkckk",
]) {
  const origin = "chrome-extension://" + id + "/";
  const batch = Buffer.concat([frame("{"), probe]);
  let bytes = exchange(origin, batch, 0);
  for (const error of [
    "The message could not be read",
    "Unknown message from the browser",
  ]) {
    const length = bytes.readUInt32LE();
    assert.ok(length > 0 && length <= bytes.length - 4);
    assert.deepEqual(JSON.parse(bytes.toString("utf8", 4, 4 + length)), {
      ok: false,
      error,
    });
    bytes = bytes.subarray(4 + length);
  }
  assert.equal(bytes.length, 0);
  assert.equal(exchange(origin, probe.subarray(0, 5), 1).length, 0);
  assert.equal(exchange(origin + "other", probe, 1).length, 0);
}
console.log(
  "PASS browser relay: both origins, framing, IPC and rejected inputs.",
);
