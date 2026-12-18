import { describe, expect, it } from "vitest";
import { type LiveActivityInstance, type LiveActivityStarter, LiveActivitySync } from "./live-activity-sync";

function instance(fail: { update?: boolean } = {}): LiveActivityInstance<string> {
  return {
    startedAt: Date.now(),
    isActive: () => true,
    update: async () => {
      if (fail.update) throw new Error("update refused");
    },
    end: async () => undefined,
    watchPushToken: () => () => undefined,
  };
}

describe("LiveActivitySync diagnostics", () => {
  it("reports a failed start and tries again on the next show", async () => {
    let calls = 0;
    const starter: LiveActivityStarter<string> = {
      start: () => {
        calls += 1;
        if (calls === 1) throw new Error("visibility");
        return instance();
      },
      getInstances: () => [],
    };
    const failures: string[] = [];
    const sync = new LiveActivitySync(starter, { failed: (stage, error) => failures.push(`${stage}:${String(error)}`) });
    await sync.show("a");
    expect(failures).toEqual(["start:Error: visibility"]);
    await sync.show("a");
    expect(calls).toBe(2);
  });

  it("reports a failed update and starts a new activity", async () => {
    let starts = 0;
    const starter: LiveActivityStarter<string> = {
      start: () => {
        starts += 1;
        return instance({ update: starts === 1 });
      },
      getInstances: () => [],
    };
    const failures: string[] = [];
    const sync = new LiveActivitySync(starter, { failed: (stage) => failures.push(stage) });
    await sync.show("a");
    await sync.show("b");
    expect(failures).toEqual(["update"]);
    expect(starts).toBe(2);
  });
});
