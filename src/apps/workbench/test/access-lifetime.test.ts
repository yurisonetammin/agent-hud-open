import assert from "node:assert/strict";
import { test } from "node:test";
import type { NoticeListener, WorkbenchApi } from "../src/api/workbench-api.ts";
import { createMockApi } from "../src/mock/api.ts";
import { Store } from "../src/state/store.ts";
import { initialState } from "../src/state/model.ts";

// Hold a completed response even if its signal is cancelled, just as a
// client can already have scheduled delivery of a response to the store.
function gate() {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { wait, release };
}

function fixture() {
  const mock = createMockApi();
  const streams: NoticeListener[] = [];
  const arrived = gate();
  const delayed = gate();
  let hold = "";
  const api: WorkbenchApi = {
    async read(request, signal) {
      const value = await mock.api.read(request, signal);
      if (hold === request.operation) {
        hold = "";
        arrived.release();
        await delayed.wait;
      }
      return value;
    },
    events(since, listener, signal) {
      streams.push(listener);
      mock.api.events(since, listener, signal);
    },
  };
  const store = new Store(api, {
    setTimeout: (run, ms) => setTimeout(run, Math.min(5, ms)),
    clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
    now: Date.now,
  });
  return {
    store,
    streams,
    control: mock.control,
    delay(operation: string) {
      hold = operation;
    },
    arrived: arrived.wait,
    release: delayed.release,
  };
}

async function until(ready: () => boolean) {
  for (let i = 0; i < 400; i++) {
    if (ready()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail("state did not settle");
}

test("a late reconnect grant cannot resurrect a revoked page", async () => {
  const { store, control, streams, delay, arrived, release } = fixture();
  await store.start();
  delay("me");
  control.drop();
  await arrived;
  store.revoke();
  const reads = control.reads.length;
  release();
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.deepEqual(store.current, { ...initialState(), status: "revoked" });
  assert.equal(control.reads.length, reads);
  assert.equal(streams.length, 1);
});

test("an old subscription cannot revoke or restart a new one", async () => {
  const { store, control, streams } = fixture();
  await store.start();
  const old = streams[0];
  await store.retry();
  const reads = control.reads.length;
  old.state("forbidden");
  old.state("closed");
  old.notice({ type: "revoked", revision: "old", resources: [] });
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(store.current.connection, "open");
  assert.equal(store.current.status, "ready");
  assert.equal(control.reads.length, reads);
  assert.equal(streams.length, 2);
  store.stop();
});

test("a new grant never shares a snapshot with old data or a late history page", async () => {
  const { store, control, delay, arrived, release } = fixture();
  await store.start();
  store.selectSession("s_cur_ide_1");
  await until(() => !!store.current.session?.history.length);
  delay("history");
  const late = store.refreshSession(new Set(["history"]), false);
  await arrived;
  const leaked: string[] = [];
  store.subscribe(() => {
    const state = store.current;
    if (
      state.me?.scopes.length === 1 &&
      (state.requests.length ||
        state.held.length ||
        state.session ||
        state.selection.sessionKey)
    )
      leaked.push(state.status);
  });
  control.set({ scopes: ["list"] });
  control.drop();
  await until(() => store.current.resync.state === "done");
  release();
  await late;
  assert.deepEqual(leaked, []);
  assert.equal(store.current.session, null);
  assert.equal(store.current.me?.scopes.length, 1);
  assert.equal(store.current.requestsLoad.status, "idle");
  assert.equal(store.current.heldLoad.status, "idle");
  store.stop();
});

test("a grant without list permission submits no project, session or agent reads", async () => {
  const { store, control } = fixture();
  control.set({ scopes: [] });
  await store.start();
  store.selectProject("p_hud_a");
  store.selectSession("s_cur_ide_1");
  await store.refreshLists(["projects", "agents", "sessions"]);
  assert.deepEqual(
    control.reads.map((r) => r.operation),
    ["me", "operations"],
  );
  assert.equal(store.current.selection.projectId, null);
  assert.equal(store.current.session, null);
  store.stop();
});
