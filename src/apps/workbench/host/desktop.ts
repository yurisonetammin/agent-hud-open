import { execFile } from "node:child_process";
import { realpathSync } from "node:fs";
import { isAbsolute } from "node:path";

// This process is not an engine owner. It has no generic browser -> IPC bridge.
export interface Desktop {
  snapshot(): Promise<unknown>;
  catalog(): Promise<unknown>;
  inboxes?(project: string): Promise<unknown>;
  exchanges?(project: string): Promise<unknown>;
  detail(id: string): Promise<unknown>;
  delivery?(params: Record<string, unknown>): Promise<unknown>;
}

export function desktop(engine: string): Desktop {
  if (!isAbsolute(engine))
    throw new Error("An absolute engine path is required");
  const file = realpathSync(engine);
  let active = 0;
  async function call(method: string, params: Record<string, unknown>) {
    if (active >= 4) throw new Error("Desktop busy");
    active++;
    try {
      return await new Promise<unknown>((resolve, reject) => {
        const fail = () => reject(new Error("Desktop channel unavailable"));
        const proc = execFile(
          file,
          ["--app-channel"],
          {
            windowsHide: true,
            timeout: 8000,
            maxBuffer: 16 * 1024 * 1024,
            encoding: "utf8",
          },
          (error, stdout) => {
            if (error) return fail();
            try {
              const reply = JSON.parse(stdout);
              if (reply.id !== 1 || reply.error || reply.result == null)
                return fail();
              resolve(reply.result);
            } catch {
              fail();
            }
          },
        );
        proc.stdin?.on("error", fail);
        proc.stdin?.end(JSON.stringify({ id: 1, method, params }) + "\n");
      });
    } finally {
      active--;
    }
  }
  return {
    snapshot: () => call("snapshot", {}),
    delivery: (params) => call("workbench_delivery", params),
    catalog: () => call("custom_agents", { catalog: true }),
    inboxes: (project) => call("workbench_inboxes", { project }),
    exchanges: (project) => call("workbench_exchanges", { project }),
    detail: (id) =>
      call("session_detail", {
        id,
        messageTail: true,
        messageLimit: 100,
        callLimit: 1,
      }),
  };
}
