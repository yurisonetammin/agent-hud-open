// `pnpm --filter @agent-hud/workbench dev:http-mock`: builds the HTTP entry
// and serves it from the mock host on loopback, so the HTTP data source can
// be tried by hand with synthetic data and no real host.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { startMockHost } from "./server.ts";

/** The package's root, where Vite finds index.html and the config. */
export const appRoot = resolve(import.meta.dirname, "..", "..");

export async function startHttpMock(): Promise<{
  host: Awaited<ReturnType<typeof startMockHost>>;
}> {
  await build({ root: appRoot, logLevel: "warn" });
  const host = await startMockHost({ dist: resolve(appRoot, "dist") });
  return { host };
}

if (
  resolve(process.argv[1] ?? "").toLowerCase() ===
  fileURLToPath(import.meta.url).toLowerCase()
) {
  const { host } = await startHttpMock();
  console.log(`HTTP 模拟服务（合成数据，不是宿主）：${host.url}`);
  console.log("按 Ctrl+C 停止。");
}
