import { beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({
  listener: null as null | ((state: { isConnected?: boolean; type?: string }) => void),
  current: { isConnected: true, type: "WIFI" } as { isConnected?: boolean; type?: string },
}));

vi.mock("expo-network", () => ({
  addNetworkStateListener: (listener: (state: { isConnected?: boolean; type?: string }) => void) => {
    hooks.listener = listener;
    return { remove: () => undefined };
  },
  getNetworkStateAsync: async () => hooks.current,
}));
vi.mock("react-native", () => ({ AppState: { addEventListener: () => ({ remove: () => undefined }) } }));

import { subscribeNetworkMoves } from "./network-path";

describe("subscribeNetworkMoves", () => {
  beforeEach(() => {
    hooks.current = { isConnected: true, type: "WIFI" };
  });

  it("notifies when the network type changes", async () => {
    const notify = vi.fn();
    const stop = subscribeNetworkMoves(notify);
    await Promise.resolve();
    hooks.listener?.({ isConnected: true, type: "WIFI" });
    expect(notify).not.toHaveBeenCalled();
    hooks.listener?.({ isConnected: true, type: "CELLULAR" });
    expect(notify).toHaveBeenCalledTimes(1);
    stop();
  });

  it("notifies when the same network comes back after a loss", async () => {
    const notify = vi.fn();
    const stop = subscribeNetworkMoves(notify);
    await Promise.resolve();
    hooks.listener?.({ isConnected: true, type: "WIFI" });
    hooks.listener?.({ isConnected: false, type: "NONE" });
    expect(notify).not.toHaveBeenCalled();
    hooks.listener?.({ isConnected: true, type: "WIFI" });
    expect(notify).toHaveBeenCalledTimes(1);
    hooks.listener?.({ isConnected: true, type: "WIFI" });
    expect(notify).toHaveBeenCalledTimes(1);
    stop();
  });
});
