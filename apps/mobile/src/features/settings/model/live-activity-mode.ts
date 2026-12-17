import { isDynamicRecord } from "@codebot/contracts/runtime-values";

export const LIVE_ACTIVITY_MODES = ["everything", "agent", "server", "off"] as const;
export type LiveActivityMode = (typeof LIVE_ACTIVITY_MODES)[number];

export interface StoredLiveActivityMode {
  mode: LiveActivityMode;
  /** The server of the mode "server". */
  serverId: string | null;
}

export const DEFAULT_LIVE_ACTIVITY_MODE: StoredLiveActivityMode = { mode: "agent", serverId: null };

export function decodeLiveActivityMode(storedMode: string | null, storedSwitch: string | null): StoredLiveActivityMode {
  if (storedMode !== null) {
    try {
      const value: unknown = JSON.parse(storedMode);
      if (isDynamicRecord(value) && LIVE_ACTIVITY_MODES.some((mode) => mode === value.mode)) {
        const mode = value.mode as LiveActivityMode;
        return { mode, serverId: typeof value.serverId === "string" && value.serverId ? value.serverId : null };
      }
    } catch {}
  }
  return storedSwitch === "false" ? { mode: "off", serverId: null } : DEFAULT_LIVE_ACTIVITY_MODE;
}

