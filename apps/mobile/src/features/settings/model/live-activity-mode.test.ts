import { describe, expect, it } from "vitest";
import { decodeLiveActivityMode } from "./live-activity-mode";

describe("decodeLiveActivityMode", () => {
  it("migrates the old switch: on gives one agent, off gives off", () => {
    expect(decodeLiveActivityMode(null, null)).toEqual({ mode: "agent", serverId: null });
    expect(decodeLiveActivityMode(null, "true")).toEqual({ mode: "agent", serverId: null });
    expect(decodeLiveActivityMode(null, "false")).toEqual({ mode: "off", serverId: null });
  });

  it("prefers the saved mode over the old switch", () => {
    const saved = JSON.stringify({ mode: "server", serverId: "s1" });
    expect(decodeLiveActivityMode(saved, "false")).toEqual({ mode: "server", serverId: "s1" });
    expect(decodeLiveActivityMode(JSON.stringify({ mode: "everything" }), null)).toEqual({
      mode: "everything",
      serverId: null,
    });
  });

  it("ignores a saved value that is not valid", () => {
    expect(decodeLiveActivityMode("{", "false")).toEqual({ mode: "off", serverId: null });
    expect(decodeLiveActivityMode(JSON.stringify({ mode: "all" }), null)).toEqual({ mode: "agent", serverId: null });
  });
});
